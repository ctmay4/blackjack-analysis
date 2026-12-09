import { z } from "zod";
import { TrainerSession } from "./engine/trainer";
import { sessionConfig } from "./engine/session-config";
import { seededRandom } from "./engine/cards";
import type { TrainerCheckpoint } from "./engine/checkpoint";
import type { Action, Rules } from "./engine/types";
import { chartCoverage, reviewDueTargets } from "./chart-coverage";
import type {
  ChartSection,
  SessionToken,
  Snapshot,
} from "./engine/session-types";
import { IndexedDbSessionStore, StorageFailure } from "./session-store";
import {
  activeJournal,
  archiveJournal,
  beginJournal,
  captureDecision,
  emptyHistory,
  HistoryFailure,
  historySummary,
  parseHistory,
  parseArchive,
  recordReview,
} from "./session-history";
import type { SessionHistory, SessionJournal } from "./session-history";
import type { SessionStore } from "./session-store";
import {
  AdvancedProgressFailure,
  defaultAdvancedProgress,
  parseAdvancedProgress,
  storedAdvancedProgress,
} from "./advanced-progress";
import type { AdvancedProgress } from "./advanced-progress";

export type SessionErrorCode =
  | "missing"
  | "stale"
  | "storage"
  | "corrupt"
  | "unsupported"
  | "invalid"
  | "history";
export class SessionError extends Error {
  constructor(
    public code: SessionErrorCode,
    message: string,
  ) {
    super(message);
  }
}
export interface SavedSession {
  version: 1;
  id: string;
  revision: number;
  trainer: TrainerCheckpoint;
}
const envelope = z.strictObject({
  version: z.literal(1),
  id: z.string().min(1).max(100),
  revision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  trainer: z.unknown(),
});
interface CurrentSession {
  id: string;
  revision: number;
  session: TrainerSession;
}

function decode(value: unknown): CurrentSession {
  if (
    value &&
    typeof value === "object" &&
    "version" in value &&
    value.version !== 1
  )
    throw new SessionError(
      "unsupported",
      "This saved session uses an unsupported version. It has not been changed.",
    );
  try {
    const saved = envelope.parse(value);
    if (
      saved.trainer &&
      typeof saved.trainer === "object" &&
      "format" in saved.trainer &&
      saved.trainer.format !== 1
    )
      throw new SessionError(
        "unsupported",
        "This saved session uses an unsupported engine version. It has not been changed.",
      );
    return {
      id: saved.id,
      revision: saved.revision,
      session: TrainerSession.restore(saved.trainer),
    };
  } catch (error) {
    if (error instanceof SessionError) throw error;
    throw new SessionError(
      "corrupt",
      "The saved session could not be read. It has not been changed. You can discard it to start fresh.",
    );
  }
}
function current(value: unknown | null): CurrentSession {
  if (value === null)
    throw new SessionError(
      "missing",
      "This session has ended in another tab. Start a new practice session.",
    );
  return decode(value);
}
function check(current: CurrentSession, token: SessionToken) {
  if (current.id !== token.session_id || current.revision !== token.revision)
    throw new SessionError(
      "stale",
      "This session changed in another tab. Your choice was not replayed.",
    );
}
const snapshot = (value: CurrentSession): Snapshot => {
  const coaching = value.session.practiceCoaching();
  return {
    ...value.session.snapshot(),
    session_id: value.id,
    revision: value.revision,
    ...(coaching ? { coaching } : {}),
  };
};
const saved = (value: CurrentSession): SavedSession => ({
  version: 1,
  id: value.id,
  revision: value.revision,
  trainer: value.session.checkpoint(),
});

/** Controller owns lifecycle, storage and revisions, never blackjack rules. */
export class SessionController {
  constructor(
    private store: SessionStore,
    private entropy: { seed: () => number; id: () => string } = {
      seed: () => globalThis.crypto.getRandomValues(new Uint32Array(1))[0],
      id: () => globalThis.crypto.randomUUID(),
    },
    private now: () => number = () => Date.now(),
  ) {}
  private async run<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof SessionError) throw error;
      if (error instanceof HistoryFailure)
        throw new SessionError("history", error.message);
      if (error instanceof AdvancedProgressFailure)
        throw new SessionError(error.code, error.message);
      if (error instanceof StorageFailure)
        throw new SessionError("storage", error.message);
      throw new SessionError(
        "invalid",
        error instanceof Error
          ? error.message
          : "The operation failed. No changes were saved.",
      );
    }
  }
  private create(
    config: unknown,
    sessions: SessionJournal[] = [],
  ): TrainerSession {
    const parsed = sessionConfig(config);
    return new TrainerSession(config, {
      random: seededRandom(this.entropy.seed()),
      // Frequently missed targets opening mistakes (by situation) plus
      // retained cells not yet mastered under the new session's exact
      // rules (by opening cards, preserving chart-cell identity).
      drillSituations:
        parsed.practice === "missed"
          ? [
              ...new Set(
                sessions.flatMap((session) =>
                  session.stats.openingMisses.map(([key]) => key),
                ),
              ),
            ]
          : [],
      drillTargets:
        parsed.practice === "missed"
          ? reviewDueTargets(chartCoverage(sessions, parsed.rules))
          : [],
    });
  }
  load(): Promise<Snapshot | null> {
    return this.run(async () => {
      const value = await this.store.read();
      return value === null ? null : snapshot(decode(value));
    });
  }
  /** Advanced progress is independent: corrupt data here never blocks practice. */
  loadAdvancedProgress(): Promise<AdvancedProgress> {
    return this.run(async () =>
      parseAdvancedProgress(await this.store.readAdvanced()),
    );
  }
  /**
   * Atomically merge one update into the latest stored record, so a stale
   * tab/instance cannot erase scores or settings written by another.
   */
  updateAdvancedProgress(
    update: (current: AdvancedProgress) => AdvancedProgress,
  ): Promise<AdvancedProgress> {
    return this.run(() =>
      this.store.change((value, _history, _archives, rawAdvanced) => {
        const currentProgress = parseAdvancedProgress(rawAdvanced);
        let stored;
        try {
          stored = storedAdvancedProgress(update(currentProgress));
        } catch {
          throw new Error(
            "Advanced practice could not be validated. No changes were saved.",
          );
        }
        return {
          value,
          result: { scores: stored.scores, settings: stored.settings },
          advanced: stored,
        };
      }),
    );
  }
  /** Explicit recovery/reset; replaces even a corrupt record with defaults. */
  resetAdvancedProgress(): Promise<AdvancedProgress> {
    return this.run(() =>
      this.store.change((value) => {
        const stored = storedAdvancedProgress(defaultAdvancedProgress());
        return {
          value,
          result: { scores: stored.scores, settings: stored.settings },
          advanced: stored,
        };
      }),
    );
  }
  start(config: unknown): Promise<Snapshot> {
    return this.run(() =>
      this.store.change(
        (value, rawHistory, archives) => {
          if (value !== null) {
            current(value);
            throw new SessionError(
              "stale",
              "A session already exists. The latest state has been loaded.",
            );
          }
          const history = parseHistory(rawHistory);
          if (history.active)
            throw new HistoryFailure(
              "corrupt",
              "Saved history has an orphaned active session. It has not been changed. Delete saved history explicitly to recover.",
            );
          const next = {
            id: this.entropy.id(),
            revision: 0,
            session: this.create(config, [
              ...history.sessions,
              ...archives.map(parseArchive),
            ]),
          };
          history.active = beginJournal(next.id, next.session, this.now());
          recordReview(history.active, next.session);
          return { value: saved(next), result: snapshot(next), history };
        },
        sessionConfig(config).practice === "missed",
      ),
    );
  }
  private update(
    token: SessionToken,
    operation: (
      session: TrainerSession,
      sessions: SessionJournal[],
    ) => TrainerSession,
    replaceId = false,
    action?: Action,
    includeArchives = false,
  ): Promise<Snapshot> {
    return this.run(() =>
      this.store.change((value, rawHistory, archives) => {
        const before = current(value);
        check(before, token);
        if (before.revision === Number.MAX_SAFE_INTEGER)
          throw new SessionError(
            "invalid",
            "End this session and start a new one to reset its revision counter.",
          );
        const history = parseHistory(rawHistory);
        const journal = activeJournal(
          history,
          before.id,
          before.session,
          this.now(),
          before.revision,
        );
        recordReview(journal, before.session);
        const attempt = action ? captureDecision(before.session, action) : null;
        const next = {
          id: replaceId ? this.entropy.id() : before.id,
          revision: before.revision + 1,
          session: operation(
            before.session,
            includeArchives
              ? [...history.sessions, ...archives.map(parseArchive), journal]
              : [],
          ),
        };
        let archive;
        if (replaceId) {
          archive = archiveJournal(history, journal, this.now(), "replaced");
          history.active = beginJournal(
            next.id,
            next.session,
            this.now(),
            false,
            next.revision,
          );
        } else history.active = journal;
        history.active.revision = next.revision;
        recordReview(history.active, next.session, attempt);
        return { value: saved(next), result: snapshot(next), history, archive };
      }, includeArchives),
    );
  }
  choose(token: SessionToken, action: Action | "next"): Promise<Snapshot> {
    return this.update(
      token,
      (session) => {
        if (action === "next") session.nextRound();
        else session.choose(action);
        return session;
      },
      false,
      action === "next" ? undefined : action,
    );
  }
  reset(token: SessionToken, config: unknown): Promise<Snapshot> {
    return this.run(() =>
      this.update(
        token,
        (_session, sessions) => this.create(config, sessions),
        true,
        undefined,
        sessionConfig(config).practice === "missed",
      ),
    );
  }
  end(token: SessionToken): Promise<null> {
    return this.run(() =>
      this.store.change((value, rawHistory) => {
        const before = current(value);
        check(before, token);
        const history = parseHistory(rawHistory);
        const journal = activeJournal(
          history,
          before.id,
          before.session,
          this.now(),
          before.revision,
        );
        recordReview(journal, before.session);
        const archive = archiveJournal(history, journal, this.now(), "ended");
        return { value: null, result: null, history, archive };
      }),
    );
  }
  history(): Promise<SessionHistory> {
    return this.run(async () => {
      const { history: rawHistory, archives } = await this.store.readHistory();
      const metadata = parseHistory(rawHistory);
      metadata.sessions.push(...archives.map(parseArchive));
      const history = parseHistory(metadata);
      return {
        sessions: history.sessions
          .slice()
          .sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0)),
        totals: historySummary(history.sessions),
      };
    });
  }
  coverage(token: SessionToken, rules: Rules) {
    return this.run(async () => {
      const { history: raw, archives } = await this.store.readHistory();
      const history = parseHistory(raw);
      const active = history.active;
      if (
        active &&
        (active.id !== token.session_id || active.revision !== token.revision)
      )
        throw new SessionError("stale", "Practice changed in another tab.");
      return chartCoverage(
        [
          ...history.sessions,
          ...archives.map(parseArchive),
          ...(active ? [active] : []),
        ],
        rules,
      );
    });
  }
  /**
   * Consistent snapshot of all local practice data, including hidden cards.
   * Saved advanced progress is included only when a record exists, so
   * backups made before it was persisted keep their exact original shape.
   */
  backup(): Promise<string> {
    return this.run(() =>
      this.store.change((value, rawHistory, archives, rawAdvanced) => {
        const active = value === null ? null : decode(value);
        const history = parseHistory(rawHistory);
        history.sessions.push(...archives.map(parseArchive));
        if (active) {
          history.active = activeJournal(
            history,
            active.id,
            active.session,
            this.now(),
            active.revision,
          );
          recordReview(history.active, active.session);
        } else if (history.active) {
          throw new Error(
            "Saved history has an orphaned active session. No backup was created.",
          );
        }
        parseHistory(history);
        const advanced =
          rawAdvanced === null || rawAdvanced === undefined
            ? undefined
            : storedAdvancedProgress(parseAdvancedProgress(rawAdvanced));
        return {
          value,
          result: JSON.stringify(
            {
              format: "blackjack-studio-backup",
              version: 1,
              exportedAt: this.now(),
              active: value,
              history,
              ...(advanced ? { advancedProgress: advanced } : {}),
            },
            null,
            2,
          ),
        };
      }, true),
    );
  }
  /** Explicit replacement: validation and writes either all succeed or do nothing. */
  restoreBackup(text: string): Promise<null> {
    return this.run(async () => {
      if (new TextEncoder().encode(text).length > 25 * 1024 * 1024)
        throw new Error("Backup exceeds the 25 MiB limit.");
      const backup = z
        .strictObject({
          format: z.literal("blackjack-studio-backup"),
          version: z.literal(1),
          exportedAt: z.number().int().nonnegative().max(8640000000000000),
          active: z.unknown(),
          history: z.unknown(),
          // Optional for backups made before advanced progress was saved.
          advancedProgress: z.unknown().optional(),
        })
        .parse(JSON.parse(text));
      if (backup.active === undefined || backup.history == null)
        throw new Error("Backup is missing practice data.");
      if (backup.advancedProgress === null)
        throw new Error("Backup advanced practice is invalid.");
      // Absent in an older backup: restore replaces, so progress clears.
      const restoredAdvanced =
        backup.advancedProgress === undefined
          ? null
          : storedAdvancedProgress(
              parseAdvancedProgress(backup.advancedProgress),
            );
      const active = backup.active === null ? null : decode(backup.active);
      const history = parseHistory(backup.history);
      if (
        history.active &&
        (!active ||
          history.active.id !== active.id ||
          history.active.revision !== active.revision)
      )
        throw new Error("Backup active practice and history do not match.");
      if (
        active &&
        history.active &&
        (JSON.stringify(history.active.config) !==
          JSON.stringify(active.session.config) ||
          JSON.stringify(history.active.stats) !==
            JSON.stringify(active.session.stats.checkpoint()) ||
          history.active.bankroll !== active.session.bankroll)
      )
        throw new Error("Backup active scores and history do not match.");
      // A fresh identity prevents stale tabs replaying actions against restored data.
      if (active) {
        active.id = this.entropy.id();
        active.revision = 0;
        if (history.active) {
          history.active.id = active.id;
          history.active.revision = 0;
        }
      }
      parseHistory(history);
      const restoredArchives = history.sessions.map((session) => ({
        id: session.id,
        value: { version: 1, session },
      }));
      history.sessions = [];
      return this.store.change(() => ({
        value: active ? saved(active) : null,
        history,
        advanced: restoredAdvanced,
        clearArchives: true,
        restoredArchives,
        result: null,
      }));
    });
  }
  /** Explicit deletion, never changes the active game or its score. */
  clearHistory(): Promise<null> {
    return this.run(() =>
      this.store.change((value, rawHistory) => {
        const history = emptyHistory();
        try {
          history.active = parseHistory(rawHistory).active;
        } catch (error) {
          if (!(error instanceof HistoryFailure)) throw error;
        }
        return { value, result: null, history, clearArchives: true };
      }),
    );
  }
  chart(token?: SessionToken): Promise<ChartSection[]> {
    return this.run(async () => {
      const active = current(await this.store.read());
      if (token) check(active, token);
      return active.session.strategyChart();
    });
  }
  /** Explicit recovery only; never silently erase corrupt or future-version data. */
  discardSavedSession(): Promise<null> {
    return this.run(() =>
      this.store.change((_value, rawHistory) => {
        try {
          const history = parseHistory(rawHistory);
          history.active = null;
          return { value: null, result: null, history };
        } catch (error) {
          if (!(error instanceof HistoryFailure)) throw error;
          return { value: null, result: null };
        }
      }),
    );
  }
}
export const sessionController = new SessionController(
  new IndexedDbSessionStore(),
);
