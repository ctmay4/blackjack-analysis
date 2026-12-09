import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  betUnits,
  defaultRamp,
  defaultSimulationRules,
  deviationAction,
  deviations,
  indexSource,
  simulationNames,
  simulationModes,
  simulationRules,
  validateRamp,
  validateSimulation,
} from "./advanced-practice";
import type { SimulationMessage, SimulationRequest } from "./advanced-practice";
import { withAdvancedScore } from "./advanced-progress";
import type {
  AdvancedExercise,
  AdvancedProgress,
  AdvancedTab,
  ExerciseScore,
  SimulationPrediction,
} from "./advanced-progress";
import { sessionController } from "./session-controller";
import { SimulationIntervals } from "./SimulationIntervals";
import CountingPractice from "./CountingPractice";
import "./advanced.css";

const countQuestion = () => (Math.floor(Math.random() * 19) - 6) / 2;
const deviationQuestion = () => {
  const target = deviations[Math.floor(Math.random() * deviations.length)];
  return { target, count: target.index + Math.floor(Math.random() * 5) - 2 };
};

export default function AdvancedPractice({
  simulationOnly = false,
  active = true,
  onSimulation,
  reloadKey = 0,
}: {
  simulationOnly?: boolean;
  active?: boolean;
  onSimulation?: () => void;
  reloadKey?: number;
}) {
  const [tab, setTab] = useState(simulationOnly ? "ev" : "bet");
  const [rules, setRules] = useState({ ...defaultSimulationRules });
  const [ramp, setRamp] = useState([...defaultRamp]);
  const [count, setCount] = useState(countQuestion);
  const [answer, setAnswer] = useState("");
  const [betFeedback, setBetFeedback] = useState("");
  const [betScore, setBetScore] = useState({ correct: 0, total: 0 });
  const [question, setQuestion] = useState(deviationQuestion);
  const [deviationFeedback, setDeviationFeedback] = useState("");
  const [deviationScore, setDeviationScore] = useState({
    correct: 0,
    total: 0,
  });
  const [runningScore, setRunningScore] = useState<ExerciseScore>({
    correct: 0,
    total: 0,
  });
  const [trueScore, setTrueScore] = useState<ExerciseScore>({
    correct: 0,
    total: 0,
  });
  const [progressReady, setProgressReady] = useState(false);
  const [progressError, setProgressError] = useState("");
  const [countingGeneration, setCountingGeneration] = useState(0);
  const [seed, setSeed] = useState(42);
  const [rounds, setRounds] = useState("1000");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [prediction, setPrediction] =
    useState<SimulationPrediction>("uncertain");
  const [message, setMessage] = useState<SimulationMessage | null>(null);
  const [lastRun, setLastRun] = useState<{
    result: Extract<SimulationMessage, { type: "result" }>;
    request: SimulationRequest & { rules: typeof defaultSimulationRules };
    prediction: string;
  } | null>(null);
  const [running, setRunning] = useState(false);
  const worker = useRef<Worker | null>(null);
  const applyProgress = (data: AdvancedProgress) => {
    setRunningScore(data.scores.runningCount);
    setTrueScore(data.scores.trueCount);
    setBetScore(data.scores.betSizing);
    setDeviationScore(data.scores.deviations);
    setRamp([...data.settings.ramp]);
    setSeed(data.settings.simulation.seed);
    setRounds(String(data.settings.simulation.rounds));
    setPrediction(data.settings.simulation.prediction);
    setRules({ ...data.settings.simulation.rules });
    if (!simulationOnly) setTab(data.settings.tab);
  };
  const persistProgress = async (
    update: (current: AdvancedProgress) => AdvancedProgress,
  ): Promise<AdvancedProgress | null> => {
    try {
      const saved = await sessionController.updateAdvancedProgress(update);
      setProgressError("");
      return saved;
    } catch (error) {
      setProgressError(
        error instanceof Error
          ? error.message
          : "Advanced practice could not be saved.",
      );
      return null;
    }
  };
  const persistScore = (exercise: AdvancedExercise, correct: boolean) => {
    void persistProgress((current) =>
      withAdvancedScore(current, exercise, correct),
    ).then((saved) => {
      if (!saved) return;
      if (exercise === "runningCount")
        setRunningScore(saved.scores.runningCount);
      else if (exercise === "trueCount") setTrueScore(saved.scores.trueCount);
      else if (exercise === "betSizing") setBetScore(saved.scores.betSizing);
      else setDeviationScore(saved.scores.deviations);
    });
  };
  const persistSimulation = (
    patch: Partial<AdvancedProgress["settings"]["simulation"]>,
  ) => {
    void persistProgress((current) => ({
      ...current,
      settings: {
        ...current.settings,
        simulation: { ...current.settings.simulation, ...patch },
      },
    }));
  };
  const changeRules = (next: typeof defaultSimulationRules) => {
    setRules(next);
    setMessage(null);
    try {
      simulationRules(next);
    } catch {
      return;
    }
    persistSimulation({ rules: { ...next } });
  };
  const loadProgress = async (): Promise<AdvancedProgress | null> => {
    try {
      const data = await sessionController.loadAdvancedProgress();
      setProgressError("");
      return data;
    } catch (error) {
      setProgressError(
        error instanceof Error
          ? error.message
          : "Saved advanced practice could not be loaded.",
      );
      return null;
    }
  };
  const resetProgress = () => {
    if (
      !window.confirm(
        "Reset all saved advanced-practice scores and settings to their defaults? Your active practice and saved history will be kept.",
      )
    )
      return;
    void sessionController
      .resetAdvancedProgress()
      .then((saved) => {
        setProgressError("");
        applyProgress(saved);
        setCountingGeneration((value) => value + 1);
        setAnswer("");
        setBetFeedback("");
        setCount(countQuestion());
        setQuestion(deviationQuestion());
        setDeviationFeedback("");
        setMessage(null);
        setLastRun(null);
      })
      .catch((error: Error) => setProgressError(error.message));
  };
  useEffect(() => {
    let cancelled = false;
    void loadProgress().then((data) => {
      if (cancelled) return;
      if (data) applyProgress(data);
      setProgressReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const reloadSeen = useRef(reloadKey);
  useEffect(() => {
    if (reloadKey === reloadSeen.current) return;
    reloadSeen.current = reloadKey;
    let cancelled = false;
    void loadProgress().then((data) => {
      if (data && !cancelled) applyProgress(data);
    });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);
  const wasActive = useRef(active);
  useEffect(() => {
    const becameActive = active && !wasActive.current;
    wasActive.current = active;
    if (!simulationOnly || !becameActive) return;
    let cancelled = false;
    void loadProgress().then((data) => {
      if (data && !cancelled) applyProgress(data);
    });
    return () => {
      cancelled = true;
    };
  }, [active, simulationOnly]);
  useEffect(() => () => worker.current?.terminate(), []);
  useLayoutEffect(() => {
    if (active) return;
    worker.current?.terminate();
    worker.current = null;
    setRunning(false);
    setMessage(null);
  }, [active]);
  const stop = () => {
    worker.current?.terminate();
    worker.current = null;
    setRunning(false);
  };
  const run = () => {
    try {
      const blocks = Number(rounds) / 50;
      const request = { seed, blocks, ramp, rules };
      validateSimulation(request);
      stop();
      const current = new Worker(
        new URL("./advanced.worker.ts", import.meta.url),
        { type: "module" },
      );
      worker.current = current;
      setRunning(true);
      setMessage({ type: "progress", completed: 0, total: blocks });
      current.onmessage = (event: MessageEvent<SimulationMessage>) => {
        if (worker.current !== current) return;
        setMessage(event.data);
        if (event.data.type === "result")
          setLastRun({ result: event.data, request, prediction });
        if (event.data.type !== "progress") stop();
      };
      current.onerror = () => {
        if (worker.current !== current) return;
        setMessage({
          type: "error",
          message: "Simulation worker failed. Try again.",
        });
        stop();
      };
      current.postMessage(request);
    } catch (error) {
      setMessage({
        type: "error",
        message: error instanceof Error ? error.message : "Simulation failed.",
      });
    }
  };
  if (!active) return null;
  if (!progressReady) return <p role="status">Loading advanced practice…</p>;
  return (
    <div
      className={`advanced-practice${simulationOnly ? " simulation-layout" : ""}`}
    >
      <p className="advanced-intro">
        Your active hand, basic-strategy scores, and history stay unchanged.
        {simulationOnly
          ? " Your simulation settings are saved on this device and restored after reload; the last completed run stays only until reload. Switching modes cancels any run in progress."
          : " Exercise scores and settings are saved on this device and remain when this overlay closes or you reload. The current question and feedback reset when the overlay closes."}{" "}
        Virtual units only; not betting advice.
      </p>
      <p>
        <button
          type="button"
          className="button secondary"
          onClick={resetProgress}
        >
          Reset saved advanced progress
        </button>
      </p>
      {progressError && (
        <p className="form-warning" role="alert">
          {progressError}
        </p>
      )}
      {!simulationOnly && (
        <div
          className="advanced-choices"
          role="group"
          aria-label="Advanced exercise"
        >
          {[
            ["running-count", "Running count"],
            ["true-count", "True count"],
            ["bet", "Bet sizing"],
            ["deviation", "Deviations"],
            ["ev", "Expected value"],
          ].map(([id, label]) => (
            <button
              key={id}
              className="button secondary"
              aria-pressed={tab === id}
              onClick={() => {
                if (id === "ev" && onSimulation) {
                  onSimulation();
                  return;
                }
                setTab(id as AdvancedTab);
                void persistProgress((current) => ({
                  ...current,
                  settings: { ...current.settings, tab: id as AdvancedTab },
                }));
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {!simulationOnly && (
        <p className="form-note">
          Hi-Lo: 2–6 = +1; 7–9 = 0; tens/aces = −1. True count = running count ÷
          decks remaining. Here, floor toward negative infinity. Counting drills
          use separate cards and supplied deck amounts, not your active session.
        </p>
      )}
      <CountingPractice
        key={countingGeneration}
        mode={tab}
        runningScore={runningScore}
        trueScore={trueScore}
        onScore={(exercise, correct) => persistScore(exercise, correct)}
      />
      <fieldset
        className="simulation-ramp"
        disabled={running}
        hidden={tab === "running-count" || tab === "true-count"}
      >
        <legend>Betting ramp (base units)</legend>
        <p>
          Use nondecreasing whole-unit wagers, 1–100. This is a configurable
          exercise, not an optimized bankroll strategy.
        </p>
        <div className="advanced-ramp">
          {ramp.map((value, i) => (
            <label className="field" key={i}>
              TC {i === 0 ? "≤0" : i === 4 ? "≥4" : i}
              <input
                type="number"
                min="1"
                max="100"
                step="1"
                required
                value={value}
                onChange={(e) => {
                  const next = ramp.map((n, j) =>
                    j === i ? Number(e.target.value) : n,
                  );
                  setRamp(next);
                  setBetFeedback("");
                  setBetScore({ correct: 0, total: 0 });
                  setMessage(null);
                  try {
                    validateRamp(next);
                  } catch {
                    return;
                  }
                  void persistProgress((current) => ({
                    ...current,
                    scores: {
                      ...current.scores,
                      betSizing: { correct: 0, total: 0 },
                    },
                    settings: { ...current.settings, ramp: [...next] },
                  }));
                }}
              />
            </label>
          ))}
        </div>
      </fieldset>
      {tab === "bet" && (
        <section aria-label="Bet sizing exercise">
          <h3>Apply your ramp</h3>
          <p>
            True count: <strong>{count}</strong>. How many base units?
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (betFeedback) return;
              try {
                const expected = betUnits(count, ramp);
                const correct = Number(answer) === expected;
                persistScore("betSizing", correct);
                setBetFeedback(
                  `${correct ? "Correct." : "Not quite."} Floor TC to ${Math.floor(count)}; your ramp calls for ${expected} units.`,
                );
              } catch (error) {
                setBetFeedback(
                  error instanceof Error ? error.message : "Invalid ramp.",
                );
              }
            }}
          >
            <label className="field">
              Your bet in units
              <input
                type="number"
                min="1"
                max="100"
                step="1"
                required
                value={answer}
                disabled={!!betFeedback}
                onChange={(e) => setAnswer(e.target.value)}
              />
            </label>
            <button className="button primary" disabled={!!betFeedback}>
              Check bet
            </button>
          </form>
          <p role="status">{betFeedback}</p>
          <p>
            {betScore.correct} correct / {betScore.total} scored
          </p>
          <button
            className="button secondary"
            onClick={() => {
              setCount(countQuestion());
              setAnswer("");
              setBetFeedback("");
            }}
          >
            Next bet
          </button>
        </section>
      )}
      {tab === "deviation" && (
        <section aria-label="Deviation exercise">
          <h3>Selected Hi-Lo stand/hit indices</h3>
          <p>
            Fixed six-deck S17, no surrender. Four hard, non-pair openings only:
            16 vs 10, 15 vs 10, 12 vs 3, 12 vs 2. Not a complete deviation
            system; insurance and split/double indices are not included.
          </p>
          <p>
            Player {question.target.hand.join(", ")} vs dealer{" "}
            {question.target.dealer}; true count{" "}
            <strong>{question.count}</strong>.
          </p>
          <div className="advanced-choices">
            {(["hit", "stand"] as const).map((action) => (
              <button
                key={action}
                className="button secondary"
                disabled={!!deviationFeedback}
                onClick={() => {
                  const expected = deviationAction(
                    question.target.index,
                    question.count,
                  );
                  const correct = action === expected;
                  persistScore("deviations", correct);
                  setDeviationFeedback(
                    `${correct ? "Correct." : "Not quite."} ${expected === "stand" ? "Stand" : "Hit"}: stand at TC ≥ ${question.target.index}, hit below it. This is index practice, not basic-strategy scoring.`,
                  );
                }}
              >
                {action === "hit" ? "Hit" : "Stand"}
              </button>
            ))}
          </div>
          <p role="status">{deviationFeedback}</p>
          <p>
            {deviationScore.correct} correct / {deviationScore.total} scored
          </p>
          <button
            className="button secondary"
            onClick={() => {
              setQuestion(deviationQuestion());
              setDeviationFeedback("");
            }}
          >
            Next deviation
          </button>
          <p>
            <a href={indexSource} target="_blank" rel="noreferrer">
              Index reference: Wizard of Odds, Hi-Lo
            </a>{" "}
            (selected indices attributed there to Don Schlesinger).
          </p>
        </section>
      )}
      {tab === "ev" && (
        <section aria-label="Expected value exercise">
          <h3>Predict, then simulate</h3>
          <p>
            Compare basic strategy with flat betting, basic strategy with your
            ramp, and always standing with flat betting. Predict which flat-bet
            strategy has higher expected profit, then inspect the estimates—not
            just the observed winner.
          </p>
          <form
            className="simulation-form"
            onSubmit={(e) => {
              e.preventDefault();
              run();
            }}
          >
            <fieldset disabled={running}>
              <legend>Run settings</legend>
              <label className="field">
                Your prediction
                <select
                  value={prediction}
                  onChange={(e) => {
                    setPrediction(e.target.value as SimulationPrediction);
                    setMessage(null);
                    persistSimulation({
                      prediction: e.target.value as SimulationPrediction,
                    });
                  }}
                >
                  <option value="uncertain">Uncertain</option>
                  <option value="basic">Basic strategy</option>
                  <option value="stand">Always stand</option>
                </select>
              </label>
              <label className="field">
                Rounds per strategy
                <input
                  type="number"
                  min="1000"
                  max="10000"
                  step="50"
                  required
                  value={rounds}
                  onChange={(e) => {
                    setRounds(e.target.value);
                    setMessage(null);
                    const parsed = Number(e.target.value);
                    if (
                      Number.isInteger(parsed) &&
                      parsed >= 1000 &&
                      parsed <= 10000 &&
                      parsed % 50 === 0
                    )
                      persistSimulation({ rounds: parsed });
                  }}
                />
              </label>
              <details
                className="simulation-advanced"
                open={advancedOpen}
                onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}
                onInvalid={(event) => {
                  event.currentTarget.open = true;
                }}
              >
                <summary>Advanced settings</summary>
                <div className="simulation-advanced-fields">
                  <label className="field">
                    Random seed
                    <input
                      type="number"
                      min="0"
                      max="4294967295"
                      step="1"
                      required
                      value={seed}
                      onChange={(e) => {
                        const value = Number(e.target.value);
                        setSeed(value);
                        setMessage(null);
                        if (
                          Number.isSafeInteger(value) &&
                          value >= 0 &&
                          value <= 0xffffffff
                        )
                          persistSimulation({ seed: value });
                      }}
                    />
                  </label>
                  <label className="field">
                    Decks
                    <select
                      value={rules.decks}
                      onChange={(e) =>
                        changeRules({
                          ...rules,
                          decks: Number(e.target.value),
                        })
                      }
                    >
                      {[2, 4, 6, 8].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    Dealer soft 17
                    <select
                      value={String(rules.dealer_hits_soft_17)}
                      onChange={(e) =>
                        changeRules({
                          ...rules,
                          dealer_hits_soft_17: e.target.value === "true",
                        })
                      }
                    >
                      <option value="false">Stand (S17)</option>
                      <option value="true">Hit (H17)</option>
                    </select>
                  </label>
                  <label className="field">
                    Penetration (%)
                    <input
                      type="number"
                      min="50"
                      max="90"
                      step="1"
                      required
                      value={Math.round((1 - rules.penetration) * 100)}
                      onChange={(e) =>
                        changeRules({
                          ...rules,
                          penetration: (100 - Number(e.target.value)) / 100,
                        })
                      }
                    />
                  </label>
                  <label className="field">
                    Maximum splits
                    <select
                      value={rules.max_splits}
                      onChange={(e) =>
                        changeRules({
                          ...rules,
                          max_splits: Number(e.target.value),
                        })
                      }
                    >
                      {[0, 1, 2, 3].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div
                    className="simulation-rule-options"
                    role="group"
                    aria-label="Optional table rules"
                  >
                    {(
                      [
                        ["allow_surrender", "Late surrender"],
                        ["double_after_split", "Double after split"],
                        ["resplit_aces", "Re-split aces"],
                        ["one_card_on_split_aces", "One card on split aces"],
                      ] as const
                    ).map(([key, label]) => (
                      <label className="simulation-check" key={key}>
                        <input
                          type="checkbox"
                          checked={rules[key]}
                          onChange={(e) =>
                            changeRules({ ...rules, [key]: e.target.checked })
                          }
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </div>
              </details>
              <button className="button primary simulation-submit">
                Run simulation
              </button>
            </fieldset>
          </form>
          {running && (
            <button
              className="button secondary"
              onClick={() => {
                stop();
                setMessage(null);
              }}
            >
              Cancel simulation
            </button>
          )}
          <p role="status">
            {message?.type === "progress"
              ? `Simulating ${message.completed * 50} of ${message.total * 50} rounds per strategy…`
              : message?.type === "error"
                ? message.message
                : message?.type === "result"
                  ? `Simulation complete: ${message.rounds} rounds per strategy.`
                  : ""}
          </p>
          {lastRun && (
            <>
              <h3>Last completed run</h3>
              <SimulationIntervals estimates={lastRun.result.estimates} />
              <details className="simulation-run-settings">
                <summary>Settings used for this run</summary>
                <p>
                  {lastRun.result.rounds.toLocaleString()} rounds per strategy ·
                  Seed {lastRun.request.seed}
                  {" · "}
                  {lastRun.request.rules.decks} decks ·{" "}
                  {lastRun.request.rules.dealer_hits_soft_17 ? "H17" : "S17"}
                  {" · "}
                  {Math.round((1 - lastRun.request.rules.penetration) * 100)}%
                  penetration
                  {" · "}
                  {lastRun.request.rules.max_splits} maximum splits
                  {" · "}Ramp: {lastRun.request.ramp.join(" / ")}
                </p>
                <p>
                  Late surrender:{" "}
                  {lastRun.request.rules.allow_surrender ? "yes" : "no"} ·
                  Double after split:{" "}
                  {lastRun.request.rules.double_after_split ? "yes" : "no"} ·
                  Re-split aces:{" "}
                  {lastRun.request.rules.resplit_aces ? "yes" : "no"} · One card
                  on split aces:{" "}
                  {lastRun.request.rules.one_card_on_split_aces ? "yes" : "no"}
                </p>
              </details>
              <div
                className="advanced-results"
                role="region"
                aria-label="Simulation estimates"
                tabIndex={0}
              >
                <table>
                  <caption>
                    Net base units per initial round; approximate 95% confidence
                    intervals
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Strategy</th>
                      <th scope="col">Mean</th>
                      <th scope="col">Low</th>
                      <th scope="col">High</th>
                    </tr>
                  </thead>
                  <tbody>
                    {simulationModes.map((mode) => (
                      <tr key={mode}>
                        <th scope="row">{simulationNames[mode]}</th>
                        {[
                          lastRun.result.estimates[mode].mean,
                          lastRun.result.estimates[mode].low,
                          lastRun.result.estimates[mode].high,
                        ].map((n, i) => (
                          <td key={i}>{n.toFixed(4)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                Your prediction:{" "}
                {lastRun.prediction === "basic"
                  ? "Basic strategy"
                  : lastRun.prediction === "stand"
                    ? "Always stand"
                    : "Uncertain"}
                .{" "}
                {lastRun.result.estimates["basic-flat"].low >
                lastRun.result.estimates["stand-flat"].high
                  ? "The non-overlapping intervals support basic strategy in this run."
                  : lastRun.result.estimates["stand-flat"].low >
                      lastRun.result.estimates["basic-flat"].high
                    ? "This run favors always standing; do not treat a noisy sample as proof of a better strategy."
                    : "Intervals overlap; this run does not clearly separate the flat-bet strategies."}
              </p>
            </>
          )}
          <details>
            <summary>Simulation assumptions and limitations</summary>
            <p>
              All strategies use the selected table rules, with 3:2 blackjack
              and no insurance. Penetration is the fraction dealt before a
              shuffle; a minimum reserve of 52 cards can cause earlier shuffles.
              Basic play uses multi-deck S17/H17 tables, not deck-specific
              optimal strategy. Each independent 50-round block starts fresh.
              All dealt cards, including unused dealer hole cards, are revealed
              after settlement for the next betting count. Bets use exact decks
              remaining and floored Hi-Lo TC; no deviations, wonging, or
              bankroll limits. Splits/doubles count in net profit, not the round
              denominator.
            </p>
            <p>
              Results are Monte Carlo estimates, not exact EV, return per unit
              wagered, or risk-of-ruin estimates. Ramp results have different
              exposure and variance. Approximate normal intervals use
              independent block means (not correlated individual rounds); small
              runs may be noisy. Modes share seeds, but different strategies can
              consume different cards. These are not formal paired-difference
              tests. A higher observed profit does not guarantee future profit.
            </p>
          </details>
        </section>
      )}
    </div>
  );
}
