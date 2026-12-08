import type { Config } from "./engine/session-types";
import Card from "./Card";
import SetupOptions from "./SetupOptions";

export default function SetupScreen({
  busy,
  onSubmit,
}: {
  busy: boolean;
  onSubmit: (config: Config) => void;
}) {
  return (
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
      <section className="panel setup-panel" aria-labelledby="setup-title">
        <div className="eyebrow">QUICK START</div>
        <h2 id="setup-title">Set up your practice</h2>
        <SetupOptions busy={busy} onSubmit={onSubmit} />
      </section>
    </div>
  );
}
