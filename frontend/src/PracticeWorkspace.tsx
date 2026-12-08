import type { CSSProperties, ReactNode, RefObject } from "react";
import type { Overlay } from "./app-types";
import Card from "./Card";
import { money, percent, signedMoney } from "./format";
import { controls } from "./practice-labels";
import { targetLabel } from "./engine/practice-target";
import type { PracticeTarget } from "./engine/practice-target";
import type { Action } from "./engine/types";
import type { Snapshot } from "./engine/session-types";

export default function PracticeWorkspace({
  state,
  busy,
  timedPanel,
  actionsRef,
  onOpen,
  onPerform,
  onShowMatchup,
  onPracticeMatchup,
}: {
  state: Snapshot;
  busy: boolean;
  timedPanel: ReactNode;
  actionsRef: RefObject<HTMLDivElement | null>;
  onOpen: (
    overlay: Overlay,
    opener: HTMLElement,
    matchup?: PracticeTarget | null,
  ) => void;
  onPerform: (action: Action | "next") => void;
  onShowMatchup: (opener: HTMLElement, target: PracticeTarget) => void;
  onPracticeMatchup: (opener: HTMLElement) => void;
}) {
  const complete = state.status === "complete";
  const stats = state.stats;
  const net = state.bankroll - state.config.bankroll;
  const feedbackTitle = state.feedback_detail.illegal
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
    state.feedback_detail.correct === false || state.feedback_detail.illegal
      ? "mistake"
      : complete
        ? "complete"
        : "";
  const feedbackDrill = state.coaching?.missedOpening;
  const openingMatchup = state.coaching?.openingMatchup;
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">THE PRACTICE ROOM</div>
          <h1>Make your next move better.</h1>
        </div>
        <div className="heading-tools">
          <button
            className="text-button summary-trigger"
            onClick={(event) => onOpen("summary", event.currentTarget)}
          >
            View session summary ↗
          </button>
          <button
            className="button secondary chart-trigger"
            onClick={(event) => onOpen("chart", event.currentTarget)}
            aria-label="Open strategy chart"
          >
            <span aria-hidden="true">▦</span> Strategy chart <kbd>T</kbd>
          </button>
        </div>
      </div>
      <div className="mobile-stats" aria-label="Session at a glance">
        <div>
          <span>Accuracy</span>
          <strong>{stats.decisions ? percent(stats.accuracy) : "—"}</strong>
        </div>
        <div>
          <span>Streak</span>
          <strong>{stats.current_streak}</strong>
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
            {timedPanel}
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
                  <Card key={`${state.round_number}-${index}`} data={data} />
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
                        {hand.outcome ? ` · ${hand.outcome.toUpperCase()}` : ""}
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
                  <p className="feedback-reason">{state.coaching.reason}</p>
                )}
              </div>
            </div>
            <div className="actions" ref={actionsRef}>
              {complete ? (
                <button
                  className="action-button next"
                  disabled={busy}
                  onClick={() => void onPerform("next")}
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
                      onClick={() => void onPerform(control.action)}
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
                    onShowMatchup(event.currentTarget, openingMatchup);
                  }}
                >
                  Show this matchup <span aria-hidden="true">↗</span>
                </button>
                {feedbackDrill && (
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={(event) => {
                      onPracticeMatchup(event.currentTarget);
                    }}
                  >
                    Practice this matchup <span aria-hidden="true">↗</span>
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
                onClick={(event) => onOpen("help", event.currentTarget)}
              >
                Keyboard shortcuts ↗
              </button>
            </div>
          </div>
        </section>
        <aside className="sidebar" aria-label="Session overview" tabIndex={0}>
          <section className="panel session-panel">
            <div className="panel-heading">
              <h2>Your session</h2>
              <span className="pill">IN PROGRESS</span>
            </div>
            <div className="accuracy-block">
              <div className="metric-label">Decision accuracy</div>
              <div className="accuracy-value">
                {stats.decisions ? Math.round(stats.accuracy * 100) : "—"}
                {stats.decisions > 0 && <span>%</span>}
                <span className="accuracy-emblem" aria-hidden="true">
                  ◎
                </span>
              </div>
              <div className="progress-track">
                <span style={{ width: `${stats.accuracy * 100}%` }} />
              </div>
              <p className="metric-note">
                {stats.correct} of {stats.decisions} decisions on strategy
              </p>
            </div>
            <div className="mini-metrics">
              <div>
                <span className="metric-label">Current streak</span>
                <strong>
                  {stats.current_streak} <span className="streak-icon">↗</span>
                </strong>
                <small>Best: {stats.best_streak}</small>
              </div>
              <div>
                <span className="metric-label">Rounds played</span>
                <strong>{stats.rounds}</strong>
                <small>A little better each hand</small>
              </div>
            </div>
            <button
              className="panel-link"
              onClick={(event) => onOpen("stats", event.currentTarget)}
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
  );
}
