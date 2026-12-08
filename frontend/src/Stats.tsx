import { percent, signedMoney } from "./format";
import type { Snapshot } from "./engine/session-types";

export default function Stats({ state }: { state: Snapshot }) {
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
