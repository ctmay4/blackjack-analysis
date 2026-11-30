import { openingTarget, targetKey } from "./engine/practice-target";
import type { Rules } from "./engine/types";
import type { SessionJournal } from "./session-history";

export interface CellCoverage {
  decisions: number;
  correct: number;
  needsReview: boolean;
}
export type ChartCoverage = Record<string, CellCoverage>;

/** Score only the original two-card decision (including correction retries). */
export function chartCoverage(
  sessions: SessionJournal[],
  rules: Rules,
): ChartCoverage {
  const cells: ChartCoverage = {};
  for (const session of [...sessions].sort(
    (a, b) => (a.endedAt ?? Infinity) - (b.endedAt ?? Infinity),
  )) {
    if (
      (Object.keys(rules) as (keyof Rules)[]).some(
        (key) => rules[key] !== session.config.rules[key],
      )
    )
      continue;
    // A recovered journal may have started recording partway through its first round.
    for (const round of session.rounds.slice(session.partial ? 1 : 0)) {
      for (const decision of round.decisions) {
        if (decision.hand !== 0 || decision.cards.length !== 2) break;
        if (!decision.scored) break;
        const target = openingTarget(
          decision.cards[0].value,
          decision.cards[1].value,
          decision.dealer.value,
        );
        if (target) {
          const key = targetKey(target);
          const cell = (cells[key] ??= {
            decisions: 0,
            correct: 0,
            needsReview: false,
          });
          cell.decisions++;
          cell.correct += Number(decision.correct);
          // A required correction is not an independent recall attempt.
          cell.needsReview =
            !decision.correct ||
            (session.config.feedback_mode === "correction" &&
              decision !== round.decisions[0]);
        }
        if (session.config.feedback_mode !== "correction" || decision.correct)
          break;
      }
    }
  }
  return cells;
}
