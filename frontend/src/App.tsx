import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type {
  CSSProperties,
  FormEvent,
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
} from "react";
import { defaults } from "./engine/session-config";
import History from "./History";
import Mastery from "./Mastery";
import { useTimedPractice } from "./TimedPractice";
import AdvancedPractice from "./AdvancedPractice";
import { matchingRulePreset, rulePresets } from "./rule-presets";
import { chartTarget, targetKey, targetLabel } from "./engine/practice-target";
import type { PracticeTarget } from "./engine/practice-target";
import type { ChartCoverage } from "./chart-coverage";
import type { Action, CardData } from "./engine/types";
import type {
  ChartSection,
  Config,
  SessionToken,
  Snapshot,
} from "./engine/session-types";
import { SessionError, sessionController } from "./session-controller";

const money = (value: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    value,
  );
const signedMoney = (value: number) => `${value > 0 ? "+" : ""}${money(value)}`;
const percent = (value: number) => `${Math.round(value * 100)}%`;
const practiceNames: Record<Config["practice"], string> = {
  all: "All hands",
  hard: "Hard hands",
  soft: "Soft hands",
  pair: "Pairs",
  surrender: "Surrender",
  missed: "Frequently missed",
  targeted: "Chart drill",
};
const feedbackNames = {
  immediate: "Immediate feedback",
  correction: "Require correction",
  delayed: "After the round",
};
const controls: { action: Action; label: string; key: string }[] = [
  { action: "hit", label: "Hit", key: "H" },
  { action: "stand", label: "Stand", key: "S" },
  { action: "double", label: "Double", key: "D" },
  { action: "split", label: "Split", key: "P" },
  { action: "surrender", label: "Surrender", key: "R" },
];
const chartNames = ["Hard", "Soft", "Pairs"];
const chartName = { hard: "Hard", soft: "Soft", pair: "Pairs" } as const;
type Overlay =
  | "settings"
  | "chart"
  | "drill"
  | "stats"
  | "help"
  | "summary"
  | "history"
  | "mastery"
  | "timed"
  | "advanced"
  | null;

function moveChartFocus(event: ReactKeyboardEvent<HTMLButtonElement>) {
  const steps: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -10,
    ArrowDown: 10,
  };
  if (
    !Object.hasOwn(steps, event.key) &&
    event.key !== "Home" &&
    event.key !== "End"
  )
    return;
  event.preventDefault();
  const cells = Array.from(
    event.currentTarget
      .closest("table")!
      .querySelectorAll<HTMLButtonElement>(".chart-cell"),
  );
  const current = cells.indexOf(event.currentTarget);
  const next =
    event.key === "Home"
      ? current - (current % 10)
      : event.key === "End"
        ? current - (current % 10) + 9
        : current + steps[event.key];
  cells[Math.max(0, Math.min(cells.length - 1, next))]?.focus();
}

function Card({ data }: { data: CardData | null }) {
  if (!data)
    return (
      <div
        key="back"
        className="card back"
        role="img"
        aria-label="Face-down card"
      />
    );
  const suitNames: Record<string, string> = {
    "♥": "hearts",
    "♦": "diamonds",
    "♠": "spades",
    "♣": "clubs",
  };
  return (
    <div
      key="face"
      className={`card${["♥", "♦"].includes(data.suit) ? " red" : ""}`}
      role="img"
      aria-label={`${data.rank} of ${suitNames[data.suit] || "unspecified suit"}`}
    >
      <span className="card-corner" aria-hidden="true">
        {data.rank}
        <small>{data.suit}</small>
      </span>
      <span className="card-center" aria-hidden="true">
        {data.suit}
      </span>
      <span className="card-bottom" aria-hidden="true">
        {data.rank}
      </span>
    </div>
  );
}

function Modal({
  title,
  eyebrow,
  className,
  opener,
  onClose,
  children,
}: {
  title: string;
  eyebrow: string;
  className?: string;
  opener: HTMLElement | null;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const previouslyFocused =
      opener ?? (document.activeElement as HTMLElement | null);
    dialog.showModal();
    return () => {
      dialog.close();
      previouslyFocused?.focus({ preventScroll: true });
    };
  }, [opener]);
  return (
    <dialog
      ref={ref}
      className={className}
      aria-labelledby="dialog-title"
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const focusable = Array.from(
          ref.current!.querySelectorAll<HTMLElement>(
            "button, [href], input, select, textarea, summary, [tabindex]",
          ),
        ).filter(
          (element) =>
            element.tabIndex >= 0 &&
            !element.matches(":disabled") &&
            element.getClientRects().length > 0,
        );
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target !== ref.current) return;
        const bounds = ref.current.getBoundingClientRect();
        if (
          event.clientX < bounds.left ||
          event.clientX > bounds.right ||
          event.clientY < bounds.top ||
          event.clientY > bounds.bottom
        )
          onClose();
      }}
    >
      <div className="dialog-header">
        <div>
          <div className="eyebrow">{eyebrow}</div>
          <h2 id="dialog-title">{title}</h2>
        </div>
        <button
          className="icon-button"
          onClick={onClose}
          aria-label="Close overlay"
        >
          ×
        </button>
      </div>
      {children}
    </dialog>
  );
}

function Settings({
  initial,
  existing,
  busy,
  onSubmit,
}: {
  initial: Config;
  existing: boolean;
  busy: boolean;
  onSubmit: (config: Config) => void;
}) {
  const [config, setConfig] = useState<Config>(() => structuredClone(initial));
  const [confirming, setConfirming] = useState(false);
  const change = <K extends keyof Config>(key: K, value: Config[K]) => {
    setConfirming(false);
    setConfig((old) => {
      const updated = { ...old, [key]: value };
      if (key === "practice" && value !== "targeted") delete updated.target;
      return updated;
    });
  };
  const rule = <K extends keyof Config["rules"]>(
    key: K,
    value: Config["rules"][K],
  ) => {
    setConfirming(false);
    setConfig((old) => ({ ...old, rules: { ...old.rules, [key]: value } }));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (existing && !confirming) {
      setConfirming(true);
      return;
    }
    onSubmit(config);
  };
  return (
    <form onSubmit={submit}>
      <p className="dialog-intro">
        {existing
          ? "Choose your next focus. Starting a new session saves the current session to history, then resets the hands, bankroll, and statistics."
          : "Choose what to practice and when to see feedback."}
      </p>
      <fieldset disabled={busy} className="settings-fields">
        <label className="field">
          Practice focus
          <select
            value={config.practice}
            onChange={(event) =>
              change("practice", event.target.value as Config["practice"])
            }
          >
            {Object.entries(practiceNames)
              .filter(([value]) => value !== "targeted" || config.target)
              .map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
          </select>
        </label>
        {config.target && (
          <p className="form-note">
            Drill target: {targetLabel(config.target)}. Select another cell in
            the strategy chart to change it.
          </p>
        )}
        <label className="field">
          Feedback mode
          <select
            value={config.feedback_mode}
            onChange={(event) =>
              change(
                "feedback_mode",
                event.target.value as Config["feedback_mode"],
              )
            }
          >
            {Object.entries(feedbackNames).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="field-grid">
          <label className="field">
            Starting bankroll
            <input
              type="number"
              min="0.01"
              max="1000000000"
              step="0.01"
              required
              value={config.bankroll}
              onChange={(event) =>
                change("bankroll", Number(event.target.value))
              }
            />
          </label>
          <label className="field">
            Wager
            <input
              type="number"
              min="0.01"
              max="1000000"
              step="0.01"
              required
              value={config.bet}
              onChange={(event) => change("bet", Number(event.target.value))}
            />
          </label>
        </div>
        <label className="field">
          <span id="rule-preset-label">Rule preset</span>
          <select
            value={matchingRulePreset(config.rules)?.id ?? "custom"}
            aria-labelledby="rule-preset-label"
            aria-describedby="rule-preset-note"
            onChange={(event) => {
              const preset = rulePresets.find(
                (item) => item.id === event.target.value,
              );
              if (preset) change("rules", { ...preset.rules });
            }}
          >
            <option value="custom" disabled>
              Custom rules
            </option>
            {rulePresets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
        </label>
        <p className="form-note" id="rule-preset-note">
          Presets replace all table rules: double after split, up to 3 splits,
          re-split aces, one card on split aces, and shuffle at 25% remaining.
          Blackjack pays 3:2. Edit Table rules below to customize. Strategy
          tables target multi-deck play, not dedicated single-deck strategy.
        </p>
        <details open={config.practice === "surrender" ? true : undefined}>
          <summary>Table rules</summary>
          <label className="field">
            Dealer behavior
            <select
              value={String(config.rules.dealer_hits_soft_17)}
              onChange={(event) =>
                rule("dealer_hits_soft_17", event.target.value === "true")
              }
            >
              <option value="false">Stand on soft 17</option>
              <option value="true">Hit on soft 17</option>
            </select>
          </label>
          <div className="field-grid">
            <label className="field">
              Decks
              <select
                value={config.rules.decks}
                onChange={(event) => rule("decks", Number(event.target.value))}
              >
                {Array.from({ length: 8 }, (_, index) => index + 1).map(
                  (value) => (
                    <option key={value}>{value}</option>
                  ),
                )}
              </select>
            </label>
            <label className="field">
              Maximum splits
              <select
                value={config.rules.max_splits}
                onChange={(event) =>
                  rule("max_splits", Number(event.target.value))
                }
              >
                {[0, 1, 2, 3].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="field">
            Shoe fraction remaining before shuffle
            <input
              type="number"
              min="0.01"
              max="0.99"
              step="0.01"
              required
              value={config.rules.penetration}
              onChange={(event) =>
                rule("penetration", Number(event.target.value))
              }
            />
          </label>
          {(
            [
              ["allow_surrender", "Late surrender"],
              ["double_after_split", "Double after split"],
              ["resplit_aces", "Re-split aces"],
              ["one_card_on_split_aces", "One card on split aces"],
            ] as const
          ).map(([key, label]) => (
            <label className="checkbox-field" key={key}>
              <input
                type="checkbox"
                checked={config.rules[key]}
                onChange={(event) => rule(key, event.target.checked)}
              />
              {label}
            </label>
          ))}
        </details>
        {config.practice === "surrender" && !config.rules.allow_surrender && (
          <p className="form-warning" role="status">
            Enable late surrender above to practice surrender.
          </p>
        )}
        {confirming && (
          <p className="confirmation" role="status">
            Ready to start fresh? Your current session will be saved to history
            and replaced. Ended sessions cannot be resumed.
          </p>
        )}
        <button
          className="button primary full-width"
          disabled={
            busy ||
            (config.practice === "surrender" && !config.rules.allow_surrender)
          }
        >
          {busy
            ? "Starting…"
            : !existing
              ? "Start custom practice →"
              : confirming
                ? "Confirm new session"
                : "Start new session"}
        </button>
      </fieldset>
      <p className="form-note">
        Saved in this browser. Refreshing resumes your hand; ending a session
        saves it to history. Clearing site data removes all progress. Wagers
        aren’t capped by your virtual bankroll.
      </p>
    </form>
  );
}

function SetupOptions({
  busy,
  onSubmit,
}: {
  busy: boolean;
  onSubmit: (config: Config) => void;
}) {
  const [customizing, setCustomizing] = useState(false);
  return (
    <>
      <p className="dialog-intro" id="quick-start-defaults">
        Recommended: all hands, immediate feedback, and a six-deck table. All
        money is virtual.
      </p>
      <button
        className="button primary full-width"
        aria-describedby="quick-start-defaults"
        disabled={busy}
        onClick={() => onSubmit(defaults)}
      >
        {busy ? "Starting…" : "Start practice →"}
      </button>
      <div className="setup-customize">
        <button
          type="button"
          className="text-button setup-customize-toggle"
          aria-expanded={customizing}
          aria-controls="setup-custom-settings"
          onClick={() => setCustomizing(!customizing)}
        >
          Customize practice
        </button>
        <div id="setup-custom-settings" hidden={!customizing}>
          <Settings
            initial={defaults}
            existing={false}
            busy={busy}
            onSubmit={onSubmit}
          />
        </div>
      </div>
      {!customizing && (
        <p className="form-note">
          Saved in this browser. Refreshing resumes your hand.
        </p>
      )}
    </>
  );
}

function Stats({ state }: { state: Snapshot }) {
  const stats = state.stats;
  return (
    <>
      <p className="dialog-intro">
        {stats.correct} of {stats.decisions} decisions on strategy · Best
        streak: {stats.best_streak}
      </p>
      {stats.breakdown.map((row) => (
        <div className="breakdown-row" key={row.kind}>
          <span>
            {row.kind === "pair"
              ? "Pairs"
              : `${row.kind[0].toUpperCase()}${row.kind.slice(1)} hands`}
          </span>
          <strong>
            {row.decisions ? percent(row.accuracy) : "—"}{" "}
            <small>
              {row.correct} / {row.decisions}
            </small>
          </strong>
        </div>
      ))}
      <h3 className="review-heading">Worth another look</h3>
      {!stats.missed_situations.length && (
        <p className="form-note">No missed situations yet. Keep practicing.</p>
      )}
      {stats.missed_situations.map((item) => (
        <div className="review-item" key={item.situation}>
          <span>{item.situation}</span>
          <span>
            {item.count} {item.count === 1 ? "miss" : "misses"}
          </span>
        </div>
      ))}
      <h3 className="review-heading">At the table</h3>
      <p className="form-note">
        {stats.rounds} rounds · {stats.hands} resolved hands
        <br />
        {stats.wins} wins · {stats.losses} losses · {stats.pushes} pushes ·{" "}
        {stats.surrenders} surrenders
        <br />
        Session profit: {signedMoney(state.bankroll - state.config.bankroll)}
      </p>
      <p className="form-note">
        Accuracy measures decisions, not whether the hand won. Unfinished rounds
        are not counted as outcomes.
      </p>
    </>
  );
}

function Help() {
  return (
    <>
      <div className="shortcut-list">
        {[
          ["Hit", "H"],
          ["Stand", "S"],
          ["Double down", "D"],
          ["Split", "P"],
          ["Surrender, when available", "R"],
          ["Next hand", "Enter"],
          ["Strategy chart", "T"],
          ["Session progress", "V"],
          ["Session summary / end session", "Q"],
          ["Help", "?"],
          ["Close overlay", "Esc"],
        ].map(([label, key]) => (
          <div key={key}>
            <span>{label}</span>
            <kbd>{key}</kbd>
          </div>
        ))}
      </div>
      <p className="form-note">
        Immediate feedback plays your choice, even if it’s incorrect.
        Require-correction mode asks you to retry instead. Delayed mode scores
        decisions only after the round ends. Charts remain available as an
        explicit reference in every mode. Press Q to open your summary, then Q
        again to end the session. Escape returns to practice without ending it.
      </p>
    </>
  );
}

export default function App() {
  const [state, setState] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState("");
  const [recoverable, setRecoverable] = useState(false);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const overlayOpener = useRef<HTMLElement | null>(null);
  const [mode, setMode] = useState<"practice" | "simulation">("practice");
  const timed = useTimedPractice(
    state?.session_id,
    mode === "simulation" || !!overlay || loading || !!error,
    (opener) => {
      overlayOpener.current = opener;
      setOverlay("timed");
    },
  );
  const [chart, setChart] = useState<ChartSection[] | null>(null);
  const [chartSection, setChartSection] = useState("Hard");
  const [chartMatchup, setChartMatchup] = useState<PracticeTarget | null>(null);
  const [showCoverage, setShowCoverage] = useState(false);
  const [coverage, setCoverage] = useState<ChartCoverage | null>(null);
  const [coverageError, setCoverageError] = useState(false);
  const [chartError, setChartError] = useState("");
  const [drillTarget, setDrillTarget] = useState<PracticeTarget | null>(null);
  const [feedbackDrillSource, setFeedbackDrillSource] =
    useState<SessionToken | null>(null);
  const [chartCursor, setChartCursor] = useState<Record<string, number>>({});
  const chartReturnFocus = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (drillTarget || !chartReturnFocus.current) return;
    const label = chartReturnFocus.current;
    const cell = Array.from(
      document.querySelectorAll<HTMLButtonElement>(".chart-cell"),
    ).find((button) => button.getAttribute("aria-label") === label);
    if (cell) {
      cell.focus();
      chartReturnFocus.current = null;
    }
  }, [drillTarget, chart]);
  useLayoutEffect(() => {
    if (chartMatchup && chart) {
      document
        .querySelector<HTMLButtonElement>(".chart-cell[data-matchup]")
        ?.focus();
    }
  }, [chart, chartMatchup]);
  const actionsRef = useRef<HTMLDivElement>(null);
  const pendingActionFocus = useRef(false);
  useLayoutEffect(() => {
    if (!pendingActionFocus.current || busy) return;
    pendingActionFocus.current = false;
    actionsRef.current
      ?.querySelector<HTMLButtonElement>("button:not(:disabled)")
      ?.focus({ preventScroll: true });
  }, [state, busy]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const latest = await sessionController.load();
      setState(latest);
      if (!latest) setOverlay(null);
      setError("");
      setRecoverable(false);
    } catch (err) {
      const damaged =
        err instanceof SessionError &&
        ["corrupt", "unsupported"].includes(err.code);
      setRecoverable(damaged);
      if (damaged) {
        setState(null);
        setOverlay(null);
      }
      setError(
        err instanceof Error
          ? err.message
          : "Could not load the saved session.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const mutate = useCallback(
    async (operation: () => Promise<Snapshot | null>, close = false) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setError("");
      try {
        const next = await operation();
        setState(next);
        setRecoverable(false);
        if (close) {
          setOverlay(null);
          setChart(null);
        }
        return next;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Could not save your choice.";
        setRecoverable(
          err instanceof SessionError &&
            ["corrupt", "unsupported"].includes(err.code),
        );
        if (err instanceof SessionError && err.code === "missing") {
          setState(null);
          setOverlay(null);
        }
        // Never replay an uncertain choice. Reconcile committed browser state.
        else {
          try {
            const latest = await sessionController.load();
            setState(latest);
            if (!latest) setOverlay(null);
          } catch (refreshError) {
            if (
              refreshError instanceof SessionError &&
              ["corrupt", "unsupported"].includes(refreshError.code)
            ) {
              setState(null);
              setOverlay(null);
              setRecoverable(true);
            }
          }
        }
        setError(message);
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [],
  );

  const perform = useCallback(
    async (action: Action | "next") => {
      if (!state || busyRef.current) return;
      if (
        action === "next"
          ? state.status !== "complete"
          : !state.available_actions.includes(action)
      )
        return;
      pendingActionFocus.current = true;
      const next = await mutate(() => sessionController.choose(state, action));
      if (next && action !== "next") timed.record(state, next);
    },
    [state, mutate, timed.record],
  );

  const endSession = useCallback(() => {
    if (state) void mutate(() => sessionController.end(state), true);
  }, [state, mutate]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.repeat ||
        busyRef.current
      )
        return;
      const target = event.target as HTMLElement;
      if (target.closest("select,input,textarea,[contenteditable]")) return;
      const key = event.key.toLowerCase();
      if (overlay) {
        if (overlay === "summary" && key === "q") {
          event.preventDefault();
          endSession();
        }
        return;
      }
      if (
        (key === "enter" || key === " ") &&
        target.closest("button,a,summary")
      )
        return;
      if (key === "?" || (state && ["t", "v", "q"].includes(key))) {
        event.preventDefault();
        overlayOpener.current = null;
        if (key === "t") setChartMatchup(null);
        setOverlay(
          key === "?"
            ? "help"
            : key === "t"
              ? "chart"
              : key === "v"
                ? "stats"
                : "summary",
        );
        return;
      }
      if (mode === "simulation") return;
      const shortcuts: Record<string, Action | "next"> = {
        h: "hit",
        s: "stand",
        d: "double",
        p: "split",
        r: "surrender",
        enter: "next",
      };
      const action = shortcuts[key];
      if (action) {
        event.preventDefault();
        void perform(action);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [overlay, state, perform, endSession, mode]);

  useEffect(() => {
    if (overlay !== "chart" || !state) return;
    let cancelled = false;
    setChartError("");
    setChart(null);
    setDrillTarget(null);
    chartReturnFocus.current = null;
    sessionController
      .chart(state)
      .then((data) => {
        if (!cancelled) setChart(data);
      })
      .catch((err: Error) => {
        if (!cancelled) setChartError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [overlay, state]);

  useEffect(() => {
    if (overlay !== "chart" || !state || !showCoverage) return;
    let cancelled = false;
    setCoverage(null);
    setCoverageError(false);
    sessionController.coverage(state, state.config.rules).then(
      (data) => {
        if (!cancelled) setCoverage(data);
      },
      () => {
        if (!cancelled) setCoverageError(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [overlay, showCoverage, state]);

  const complete = state?.status === "complete";
  const stats = state?.stats;
  const net = state ? state.bankroll - state.config.bankroll : 0;
  const saveSettings = (config: Config) =>
    void mutate(
      () =>
        state
          ? sessionController.reset(state, config)
          : sessionController.start(config),
      true,
    );
  const open = (
    value: Overlay,
    opener: HTMLElement,
    matchup: PracticeTarget | null = null,
  ) => {
    if (!busy) {
      overlayOpener.current = opener;
      if (value === "chart") setChartMatchup(matchup);
      setOverlay(value);
    }
  };
  const feedbackTitle = !state
    ? ""
    : state.feedback_detail.illegal
      ? "That action isn’t available"
      : state.feedback_detail.correct === false
        ? state.config.feedback_mode === "correction"
          ? "Let’s try that again"
          : `Better move: ${state.feedback_detail.recommendation}`
        : state.feedback_detail.correct === true
          ? "On strategy. Nicely done."
          : complete
            ? "Round complete"
            : state.config.feedback_mode === "delayed" &&
                state.feedback_detail.chosen
              ? "Choice played"
              : "What’s your move?";
  const feedbackTone =
    state?.feedback_detail.correct === false || state?.feedback_detail.illegal
      ? "mistake"
      : complete
        ? "complete"
        : "";
  const feedbackDrill = state?.coaching?.missedOpening;
  const openingMatchup = state?.coaching?.openingMatchup;
  const selectedDrill =
    overlay === "drill"
      ? feedbackDrillSource?.session_id === state?.session_id &&
        feedbackDrillSource?.revision === state?.revision
        ? feedbackDrill
        : null
      : drillTarget;

  return (
    <div
      className={`app-shell live-app${state && mode === "practice" ? " is-playing" : ""}`}
    >
      <header className="app-header">
        <a
          className="brand"
          href={import.meta.env.BASE_URL}
          aria-label="Blackjack Studio home"
        >
          <span className="brand-mark">♠</span>
          <span>
            blackjack<span className="brand-light"> / studio</span>
            <small>A LITTLE PRACTICE. A BETTER GAME.</small>
          </span>
        </a>
        <div className="header-toolbar">
          <div className="app-modes" role="group" aria-label="Studio mode">
            {(
              [
                ["practice", "Hand practice"],
                ["simulation", "Simulation"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                className="button secondary"
                aria-pressed={mode === id}
                disabled={busy || loading}
                onClick={() => setMode(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {state && mode === "practice" && (
            <>
              <button
                className="button secondary"
                disabled={busy || loading}
                onClick={(event) => open("mastery", event.currentTarget)}
                aria-label="Mastery exercises"
              >
                <span>
                  Mastery<span className="mastery-long"> exercises</span>
                </span>
              </button>
            </>
          )}
          <nav aria-label="Tools">
            <button
              className="icon-button labeled-tool"
              onClick={(event) => open("advanced", event.currentTarget)}
              aria-label="Open advanced practice"
              title="Advanced practice"
            >
              <span aria-hidden="true">∑</span> <span>Advanced</span>
            </button>
            <button
              className="icon-button labeled-tool"
              disabled={busy || loading}
              onClick={(event) => open("history", event.currentTarget)}
              aria-label="Open saved history"
              title="Saved history"
            >
              <span aria-hidden="true">↶</span> <span>History</span>
            </button>
            <button
              className="icon-button"
              onClick={(event) => open("help", event.currentTarget)}
              aria-label="Open help"
            >
              ?
            </button>
            <button
              className="icon-button"
              disabled={!state || busy}
              onClick={(event) => open("settings", event.currentTarget)}
              aria-label="Open session settings"
            >
              ⚙
            </button>
          </nav>
        </div>
      </header>
      <main>
        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button
              className="text-button"
              disabled={busy || loading}
              onClick={() => void load()}
            >
              Reload state ↗
            </button>
            {recoverable && (
              <button
                className="text-button"
                disabled={busy || loading}
                onClick={() => {
                  if (
                    window.confirm(
                      "Discard the saved session? Its hands and statistics cannot be recovered.",
                    )
                  )
                    void mutate(
                      () => sessionController.discardSavedSession(),
                      true,
                    );
                }}
              >
                Discard saved session
              </button>
            )}
          </div>
        )}
        <section
          className="simulation-page"
          aria-label="Simulation workspace"
          hidden={mode !== "simulation"}
        >
          <h1>Simulation</h1>
          <AdvancedPractice simulationOnly active={mode === "simulation"} />
        </section>
        {mode === "simulation" ? null : loading ? (
          <div className="loading-state" role="status">
            Getting the table ready…
          </div>
        ) : !state ? (
          <div className="setup-layout">
            <div className="setup-intro">
              <div className="eyebrow">WELCOME TO THE PRACTICE ROOM</div>
              <h1>
                A little practice.
                <br />A better game.
              </h1>
              <p>
                Build confidence one decision at a time.
                <br />
                No pressure, no real money. Just progress.
              </p>
              <div className="setup-cards" aria-hidden="true">
                <Card data={{ rank: "A", suit: "♠", value: 11 }} />
                <Card data={{ rank: "K", suit: "♥", value: 10 }} />
              </div>
              <div className="quiet-note">
                <span>✧</span>
                <p>
                  Focus on the decision, not the outcome.
                  <br />A good move can still lose a hand.
                </p>
              </div>
            </div>
            <section
              className="panel setup-panel"
              aria-labelledby="setup-title"
            >
              <div className="eyebrow">QUICK START</div>
              <h2 id="setup-title">Set up your practice</h2>
              <SetupOptions busy={busy} onSubmit={saveSettings} />
            </section>
          </div>
        ) : (
          <>
            <div className="page-heading">
              <div>
                <div className="eyebrow">THE PRACTICE ROOM</div>
                <h1>Make your next move better.</h1>
              </div>
              <div className="heading-tools">
                <button
                  className="text-button summary-trigger"
                  onClick={(event) => open("summary", event.currentTarget)}
                >
                  View session summary ↗
                </button>
                <button
                  className="button secondary chart-trigger"
                  onClick={(event) => open("chart", event.currentTarget)}
                  aria-label="Open strategy chart"
                >
                  <span aria-hidden="true">▦</span> Strategy chart <kbd>T</kbd>
                </button>
              </div>
            </div>
            <div className="mobile-stats" aria-label="Session at a glance">
              <div>
                <span>Accuracy</span>
                <strong>
                  {stats!.decisions ? percent(stats!.accuracy) : "—"}
                </strong>
              </div>
              <div>
                <span>Streak</span>
                <strong>{stats!.current_streak}</strong>
              </div>
            </div>
            <div className="workspace">
              <section
                className="table-panel"
                aria-label="Blackjack practice table"
                aria-busy={busy}
              >
                <div className="table-toolbar">
                  <span className="table-label">
                    <span className="status-dot" /> BASIC STRATEGY
                  </span>
                  {timed.panel}
                  <span className="rules-summary">
                    {state.config.rules.decks} decks <span>·</span>{" "}
                    {state.config.rules.dealer_hits_soft_17
                      ? "Hit soft 17"
                      : "Stand soft 17"}{" "}
                    <span>·</span> 3:2
                  </span>
                </div>
                <div className="play-surface">
                  <div className="table-watermark" aria-hidden="true">
                    ♠
                  </div>
                  <section className="dealer-zone" aria-label="Dealer hand">
                    <div className="hand-heading">
                      DEALER{" "}
                      <span>
                        {complete
                          ? state.dealer_total
                          : `${state.dealer_cards[0]?.value === 11 ? "A" : state.dealer_cards[0]?.value} showing`}
                      </span>
                    </div>
                    <div
                      className="cards"
                      style={
                        {
                          "--card-count": state.dealer_cards.length,
                        } as CSSProperties
                      }
                    >
                      {state.dealer_cards.map((data, index) => (
                        <Card
                          key={`${state.round_number}-${index}`}
                          data={data}
                        />
                      ))}
                    </div>
                  </section>
                  <div className="table-divider">
                    <span>BLACKJACK PAYS 3 TO 2</span>
                  </div>
                  <section className="player-zone" aria-label="Your hands">
                    <div
                      className={`player-hands${state.hands.length > 1 ? " is-split" : ""}`}
                    >
                      {state.hands.map((hand, index) => (
                        <div
                          key={index}
                          className={`player-hand${hand.active && state.hands.length > 1 ? " split-active" : ""}${!hand.active && !complete ? " split-inactive" : ""}`}
                        >
                          <div className="hand-heading">
                            {state.hands.length === 1
                              ? "YOUR HAND"
                              : `HAND ${index + 1} · ${complete ? "DONE" : hand.active ? "YOUR TURN" : hand.finished ? "DONE" : "WAITING"}`}
                            <span>
                              {hand.soft ? "Soft " : ""}
                              {hand.total}
                              {hand.total > 21 ? " · BUST" : ""}
                              {hand.outcome
                                ? ` · ${hand.outcome.toUpperCase()}`
                                : ""}
                            </span>
                          </div>
                          <div
                            className="cards"
                            style={
                              {
                                "--card-count": hand.cards.length,
                              } as CSSProperties
                            }
                          >
                            {hand.cards.map((data, cardIndex) => (
                              <Card
                                key={`${state.round_number}-${cardIndex}`}
                                data={data}
                              />
                            ))}
                          </div>
                          <div className="hand-bet">
                            <span>
                              <span className="bet-chip" aria-hidden="true">
                                ◈
                              </span>{" "}
                              {money(hand.bet)} wager
                              {hand.profit !== null
                                ? ` · ${signedMoney(hand.profit)}`
                                : ""}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                  {state.config.target && (
                    <p className="drill-target" role="status">
                      Chart drill: {targetLabel(state.config.target)}
                    </p>
                  )}
                  <div className="round-caption">
                    Round {state.round_number} <span>·</span>{" "}
                    {complete
                      ? `Complete · ${signedMoney(state.round_profit!)}`
                      : "Your turn"}
                  </div>
                </div>
                <div className="decision-area">
                  <div
                    className={`feedback ${feedbackTone}`}
                    role="status"
                    aria-live="polite"
                    aria-atomic="true"
                  >
                    <span className="feedback-icon" aria-hidden="true">
                      {feedbackTone === "mistake" ? "!" : complete ? "✓" : "↗"}
                    </span>
                    <div>
                      <strong
                        key={`${state.round_number}-${feedbackTitle}-${state.feedback}`}
                        className="feedback-message"
                      >
                        {feedbackTitle}
                      </strong>
                      <p>{state.feedback}</p>
                      {state.coaching?.reason && (
                        <p className="feedback-reason">
                          {state.coaching.reason}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="actions" ref={actionsRef}>
                    {complete ? (
                      <button
                        className="action-button next"
                        disabled={busy}
                        onClick={() => void perform("next")}
                      >
                        Next hand <span aria-hidden="true">→</span>
                        <kbd>Enter</kbd>
                      </button>
                    ) : (
                      controls
                        .filter(
                          (control) =>
                            control.action !== "surrender" ||
                            state.config.rules.allow_surrender,
                        )
                        .map((control) => (
                          <button
                            className={`action-button${control.action === "surrender" ? " surrender-action" : ""}`}
                            key={control.action}
                            disabled={
                              busy ||
                              !state.available_actions.includes(control.action)
                            }
                            onClick={() => void perform(control.action)}
                          >
                            {control.label}
                            <kbd>{control.key}</kbd>
                          </button>
                        ))
                    )}
                  </div>
                  {openingMatchup && (
                    <div className="matchup-tools">
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={(event) => {
                          setChartSection(chartName[openingMatchup.kind]);
                          open("chart", event.currentTarget, openingMatchup);
                        }}
                      >
                        Show this matchup <span aria-hidden="true">↗</span>
                      </button>
                      {feedbackDrill && (
                        <button
                          className="text-button"
                          disabled={busy}
                          onClick={(event) => {
                            setFeedbackDrillSource({
                              session_id: state.session_id,
                              revision: state.revision,
                            });
                            open("drill", event.currentTarget);
                          }}
                        >
                          Practice this matchup{" "}
                          <span aria-hidden="true">↗</span>
                        </button>
                      )}
                    </div>
                  )}
                  <div className="action-footer">
                    <span>
                      {busy
                        ? "Playing your choice…"
                        : complete
                          ? ""
                          : "Choose an action or use your keyboard"}
                    </span>
                    <button
                      className="text-button"
                      onClick={(event) => open("help", event.currentTarget)}
                    >
                      Keyboard shortcuts ↗
                    </button>
                  </div>
                </div>
              </section>
              <aside
                className="sidebar"
                aria-label="Session overview"
                tabIndex={0}
              >
                <section className="panel session-panel">
                  <div className="panel-heading">
                    <h2>Your session</h2>
                    <span className="pill">IN PROGRESS</span>
                  </div>
                  <div className="accuracy-block">
                    <div className="metric-label">Decision accuracy</div>
                    <div className="accuracy-value">
                      {stats!.decisions
                        ? Math.round(stats!.accuracy * 100)
                        : "—"}
                      {stats!.decisions > 0 && <span>%</span>}
                      <span className="accuracy-emblem" aria-hidden="true">
                        ◎
                      </span>
                    </div>
                    <div className="progress-track">
                      <span style={{ width: `${stats!.accuracy * 100}%` }} />
                    </div>
                    <p className="metric-note">
                      {stats!.correct} of {stats!.decisions} decisions on
                      strategy
                    </p>
                  </div>
                  <div className="mini-metrics">
                    <div>
                      <span className="metric-label">Current streak</span>
                      <strong>
                        {stats!.current_streak}{" "}
                        <span className="streak-icon">↗</span>
                      </strong>
                      <small>Best: {stats!.best_streak}</small>
                    </div>
                    <div>
                      <span className="metric-label">Rounds played</span>
                      <strong>{stats!.rounds}</strong>
                      <small>A little better each hand</small>
                    </div>
                  </div>
                  <button
                    className="panel-link"
                    onClick={(event) => open("stats", event.currentTarget)}
                  >
                    Explore your progress <span>↗</span>
                  </button>
                </section>
                <section className="panel bankroll-panel">
                  <div className="panel-heading">
                    <h2>Practice bankroll</h2>
                    <span className="subtle-icon" aria-hidden="true">
                      ◈
                    </span>
                  </div>
                  <div className="bankroll-value">
                    {money(state.bankroll).split(".")[0]}
                    <span>.{money(state.bankroll).split(".")[1]}</span>
                  </div>
                  <div className="bankroll-bottom">
                    <span className={net < 0 ? "negative-profit" : "profit"}>
                      {signedMoney(net)} this session
                    </span>
                    <span>{money(state.config.bet)} wager</span>
                  </div>
                </section>
                <div className="quiet-note">
                  <span aria-hidden="true">✧</span>
                  <p>
                    Focus on the decision, not the outcome.
                    <br />A good move can still lose a hand.
                  </p>
                </div>
              </aside>
            </div>
          </>
        )}
      </main>
      {overlay && (
        <Modal
          opener={overlayOpener.current}
          className={overlay === "chart" ? "chart-dialog" : undefined}
          title={
            {
              advanced: "Advanced practice",
              mastery: "Mastery exercises",
              timed: "Timed practice",
              settings: "Session settings",
              chart: "Strategy chart",
              drill: "Practice this matchup",
              stats: "Your progress",
              help: "At your fingertips",
              summary: "Session summary",
              history: "Saved history",
            }[overlay]
          }
          eyebrow={
            {
              advanced: "COUNTS, WAGERS, AND EXPECTATIONS",
              mastery: "ONE STEP AT A TIME",
              timed: "PRACTICE AT YOUR PACE",
              settings: "MAKE IT YOURS",
              chart: "A LITTLE GUIDANCE",
              drill: "REVIEW AN OPENING MISS",
              stats: "SMALL WINS ADD UP",
              help: "FIND YOUR FLOW",
              summary: "ONE HAND BETTER",
              history: "YOUR PRACTICE, OVER TIME",
            }[overlay]
          }
          onClose={() => {
            if (!busyRef.current) setOverlay(null);
          }}
        >
          {error && (
            <p className="form-warning" role="alert">
              {error}
            </p>
          )}
          {overlay === "advanced" && (
            <AdvancedPractice
              onSimulation={() => {
                setOverlay(null);
                setMode("simulation");
              }}
            />
          )}
          {overlay === "timed" && state && timed.setup(() => setOverlay(null))}
          {overlay === "mastery" && state && (
            <Mastery state={state} busy={busy} onStart={saveSettings} />
          )}
          {overlay === "settings" && state && (
            <Settings
              initial={state.config}
              existing
              busy={busy}
              onSubmit={saveSettings}
            />
          )}
          {(overlay === "stats" || overlay === "summary") && state && (
            <>
              <Stats state={state} />
              {overlay === "summary" && (
                <>
                  <p className="confirmation">
                    End this session? Your statistics and recent hands will be
                    saved to history. Unfinished rounds remain unsettled, and
                    ended sessions cannot be resumed. Press Q again to confirm,
                    or Esc to keep practicing.
                  </p>
                  <button
                    className="button primary full-width"
                    disabled={busy}
                    onClick={endSession}
                  >
                    {busy ? "Ending…" : "End session"} <kbd>Q</kbd>
                  </button>
                  <button
                    className="button secondary full-width"
                    disabled={busy}
                    onClick={() => setOverlay(null)}
                  >
                    Back to practice
                  </button>
                </>
              )}
            </>
          )}
          {overlay === "history" && (
            <History
              onClear={async () => {
                await mutate(() => sessionController.load());
              }}
            />
          )}
          {overlay === "help" && <Help />}
          {(overlay === "chart" || overlay === "drill") && (
            <>
              {overlay === "chart" && (
                <p className="dialog-intro">
                  Two-card openings for your table rules. Select a cell to start
                  a drill. Use the arrow keys to move within the chart and Enter
                  to select.
                </p>
              )}
              {selectedDrill && state ? (
                <div>
                  <h3>{targetLabel(selectedDrill)}</h3>
                  <p className="confirmation">
                    Start this chart drill? Your current session will be saved
                    to history and replaced. Hands, bankroll, and statistics
                    reset; rules, wager, and feedback mode stay unchanged. Each
                    opening repeats these card values (10 includes face cards);
                    suits and hidden cards vary. Filtered deals are for
                    practice, not profit estimates.
                  </p>
                  <button
                    className="button primary full-width"
                    disabled={busy}
                    autoFocus
                    onClick={() =>
                      saveSettings({
                        ...state.config,
                        practice: "targeted",
                        target: selectedDrill,
                      })
                    }
                  >
                    {busy ? "Starting…" : "Confirm chart drill"}
                  </button>
                  <button
                    className="button secondary full-width"
                    disabled={busy}
                    onClick={() =>
                      overlay === "drill"
                        ? setOverlay(null)
                        : setDrillTarget(null)
                    }
                  >
                    {overlay === "drill" ? "Back to practice" : "Back to chart"}
                  </button>
                </div>
              ) : overlay === "drill" ? (
                <p className="dialog-intro">
                  The opening matchup is no longer available.
                </p>
              ) : chartError ? (
                <div className="form-warning" role="alert">
                  <p>{chartError}</p>
                  <button
                    className="button secondary"
                    disabled={loading || busy}
                    onClick={() => {
                      setChartMatchup(null);
                      void load();
                    }}
                  >
                    Reload latest session
                  </button>
                </div>
              ) : !chart ? (
                <p role="status">Loading chart…</p>
              ) : (
                <>
                  <div className="chart-legend">
                    {controls.map((control) => (
                      <span key={control.action}>
                        <b className={`chart-${control.action}`}>
                          {control.action === "split"
                            ? "P"
                            : control.action === "surrender"
                              ? "R"
                              : control.key}
                        </b>
                        {control.label}
                      </span>
                    ))}
                  </div>
                  <div className="chart-tools">
                    <div role="tablist" aria-label="Hand type">
                      {chartNames.map((name) => (
                        <button
                          key={name}
                          id={`chart-tab-${name}`}
                          className="button secondary"
                          role="tab"
                          aria-selected={chartSection === name}
                          aria-controls={`chart-panel-${name}`}
                          tabIndex={chartSection === name ? 0 : -1}
                          onClick={() => setChartSection(name)}
                          onKeyDown={(event) => {
                            const index = chartNames.indexOf(name);
                            const next = {
                              ArrowLeft: (index + 2) % 3,
                              ArrowRight: (index + 1) % 3,
                              Home: 0,
                              End: 2,
                            }[event.key];
                            if (next === undefined) return;
                            event.preventDefault();
                            setChartSection(chartNames[next]);
                            document
                              .getElementById(`chart-tab-${chartNames[next]}`)
                              ?.focus();
                          }}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                    <label className="chart-coverage-toggle">
                      <input
                        type="checkbox"
                        checked={showCoverage}
                        onChange={(event) => {
                          setCoverage(null);
                          setCoverageError(false);
                          setShowCoverage(event.target.checked);
                        }}
                      />
                      Practice coverage
                    </label>
                  </div>
                  {showCoverage && (
                    <p className="chart-coverage-note" role="status">
                      {coverageError
                        ? "Practice coverage is unavailable. You can still use the strategy chart."
                        : !coverage
                          ? "Loading practice coverage…"
                          : "○ Unseen · ✓ Practiced · ! Needs review. Counts use retained, scored opening decisions with these table rules. The last opening attempt determines the status; a required retry does not clear a miss."}
                    </p>
                  )}
                  {chartMatchup &&
                    chartSection === chartName[chartMatchup.kind] && (
                      <p className="chart-matchup">
                        From your feedback: {targetLabel(chartMatchup)}
                      </p>
                    )}
                  {chart.map((section) => (
                    <div
                      key={section.name}
                      role="tabpanel"
                      id={`chart-panel-${section.name}`}
                      aria-labelledby={`chart-tab-${section.name}`}
                      hidden={section.name !== chartSection}
                    >
                      {section.name === chartSection && (
                        <div
                          className="chart-scroll"
                          role="region"
                          aria-label={`${section.name} strategy chart`}
                          tabIndex={0}
                        >
                          <table className="strategy-chart">
                            <caption>
                              {section.name} — player hand versus dealer upcard
                            </caption>
                            <thead>
                              <tr>
                                <th scope="col">You</th>
                                {[2, 3, 4, 5, 6, 7, 8, 9, 10, "A"].map(
                                  (value) => (
                                    <th scope="col" key={value}>
                                      {value}
                                    </th>
                                  ),
                                )}
                              </tr>
                            </thead>
                            <tbody>
                              {section.rows.map((row, rowIndex) => (
                                <tr key={row.label}>
                                  <th scope="row">{row.label}</th>
                                  {row.actions.map((action, index) => {
                                    const target = chartTarget(
                                      section.name,
                                      row.label,
                                      index + 2,
                                    );
                                    const key = targetKey(target);
                                    const highlighted =
                                      chartMatchup &&
                                      key === targetKey(chartMatchup);
                                    const cell = showCoverage
                                      ? coverage?.[key]
                                      : null;
                                    const status = !cell
                                      ? "Unseen"
                                      : cell.needsReview
                                        ? "Needs review"
                                        : "Practiced";
                                    const annotate =
                                      showCoverage && coverage !== null;
                                    return (
                                      <td
                                        key={index}
                                        className={`chart-${action}`}
                                        title={
                                          annotate
                                            ? `${status}: ${cell?.correct ?? 0} correct out of ${cell?.decisions ?? 0} decisions`
                                            : action
                                        }
                                      >
                                        <button
                                          type="button"
                                          className="chart-cell"
                                          data-matchup={
                                            highlighted ? "" : undefined
                                          }
                                          aria-description={
                                            annotate
                                              ? `${status}. ${cell?.correct ?? 0} correct out of ${cell?.decisions ?? 0} decisions.`
                                              : undefined
                                          }
                                          disabled={busy}
                                          tabIndex={
                                            (chartCursor[section.name] ?? 0) ===
                                            rowIndex * 10 + index
                                              ? 0
                                              : -1
                                          }
                                          onFocus={() =>
                                            setChartCursor((old) => ({
                                              ...old,
                                              [section.name]:
                                                rowIndex * 10 + index,
                                            }))
                                          }
                                          onKeyDown={moveChartFocus}
                                          aria-label={`Practice ${targetLabel(target)}: ${action}`}
                                          onClick={(event) => {
                                            chartReturnFocus.current =
                                              event.currentTarget.getAttribute(
                                                "aria-label",
                                              );
                                            setDrillTarget(target);
                                          }}
                                        >
                                          {action === "split"
                                            ? "P"
                                            : action === "surrender"
                                              ? "R"
                                              : action[0].toUpperCase()}
                                          {annotate && (
                                            <span
                                              className="cell-coverage"
                                              data-status={
                                                !cell
                                                  ? "unseen"
                                                  : cell.needsReview
                                                    ? "review"
                                                    : "practiced"
                                              }
                                              aria-hidden="true"
                                            >
                                              {cell
                                                ? `${cell.needsReview ? "!" : "✓"} ${cell.decisions}`
                                                : "○"}
                                            </span>
                                          )}
                                        </button>
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ))}
                </>
              )}
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
