import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import AppHeader from "./AppHeader";
import type { Overlay, StudioMode } from "./app-types";
import AdvancedPractice from "./AdvancedPractice";
import Help from "./Help";
import History from "./History";
import Mastery from "./Mastery";
import Modal from "./Modal";
import { chartName } from "./practice-labels";
import PracticeWorkspace from "./PracticeWorkspace";
import Settings from "./Settings";
import SetupScreen from "./SetupScreen";
import Stats from "./Stats";
import StrategyChart from "./StrategyChart";
import { usePracticeKeyboard } from "./usePracticeKeyboard";
import { targetLabel } from "./engine/practice-target";
import type { PracticeTarget } from "./engine/practice-target";
import type { ChartCoverage } from "./chart-coverage";
import type { Action } from "./engine/types";
import type {
  ChartSection,
  Config,
  SessionToken,
  Snapshot,
} from "./engine/session-types";
import { SessionError, sessionController } from "./session-controller";
import { useTimedPractice } from "./TimedPractice";

export default function App() {
  const [state, setState] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState("");
  const [recoverable, setRecoverable] = useState(false);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const overlayOpener = useRef<HTMLElement | null>(null);
  const [mode, setMode] = useState<StudioMode>("practice");
  const [advancedReloadKey, setAdvancedReloadKey] = useState(0);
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

  const onKeyboardOverlay = useCallback((value: Exclude<Overlay, null>) => {
    overlayOpener.current = null;
    setOverlay(value);
  }, []);
  const onClearChartMatchup = useCallback(() => setChartMatchup(null), []);
  usePracticeKeyboard({
    overlay,
    hasState: !!state,
    mode,
    busyRef,
    perform,
    endSession,
    onOverlay: onKeyboardOverlay,
    onClearChartMatchup,
  });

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
  const feedbackDrill = state?.coaching?.missedOpening;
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
      <AppHeader
        mode={mode}
        busy={busy}
        loading={loading}
        showMastery={!!state && mode === "practice"}
        hasState={!!state}
        onModeChange={setMode}
        onOpen={open}
      />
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
          <AdvancedPractice
            simulationOnly
            active={mode === "simulation"}
            reloadKey={advancedReloadKey}
          />
        </section>
        {mode === "simulation" ? null : loading ? (
          <div className="loading-state" role="status">
            Getting the table ready…
          </div>
        ) : !state ? (
          <SetupScreen busy={busy} onSubmit={saveSettings} />
        ) : (
          <PracticeWorkspace
            state={state}
            busy={busy}
            timedPanel={timed.panel}
            actionsRef={actionsRef}
            onOpen={open}
            onPerform={(action) => void perform(action)}
            onShowMatchup={(opener, target) => {
              setChartSection(chartName[target.kind]);
              open("chart", opener, target);
            }}
            onPracticeMatchup={(opener) => {
              setFeedbackDrillSource({
                session_id: state.session_id,
                revision: state.revision,
              });
              open("drill", opener);
            }}
          />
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
              reloadKey={advancedReloadKey}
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
                setAdvancedReloadKey((value) => value + 1);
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
                <StrategyChart
                  chart={chart!}
                  chartSection={chartSection}
                  onChartSectionChange={setChartSection}
                  showCoverage={showCoverage}
                  onToggleCoverage={(checked) => {
                    setCoverage(null);
                    setCoverageError(false);
                    setShowCoverage(checked);
                  }}
                  coverage={coverage}
                  coverageError={coverageError}
                  chartMatchup={chartMatchup}
                  chartCursor={chartCursor}
                  busy={busy}
                  onCursorChange={(section, position) =>
                    setChartCursor((old) => ({ ...old, [section]: position }))
                  }
                  onSelect={(target, label) => {
                    chartReturnFocus.current = label;
                    setDrillTarget(target);
                  }}
                />
              )}
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
