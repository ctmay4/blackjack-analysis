import { expect, it } from "vitest";
import { chartCoverage, reviewDueSituations } from "./chart-coverage";
import { beginJournal } from "./session-history";
import type { ReviewDecision } from "./session-history";
import { TrainerSession } from "./engine/trainer";
import type { CardData } from "./engine/types";

const card = (value: number): CardData => ({
  rank: (value === 11 ? "A" : String(value)) as CardData["rank"],
  suit: "♠",
  value,
});

/** One journal whose rounds are the given opening decisions, in order. */
function journal(
  rounds: boolean[][],
  opening: { cards: [number, number]; dealer: number },
  config: object = {},
  endedAt = 10,
) {
  const session = beginJournal(
    `test-${endedAt}`,
    new TrainerSession(config),
    1,
  );
  session.endedAt = endedAt;
  session.rounds = rounds.map((decisions, index) => ({
    number: index + 1,
    complete: false,
    dealer: [card(opening.dealer), null],
    hands: [
      {
        cards: opening.cards.map(card),
        bet: 10,
        outcome: null,
        profit: null,
      },
    ],
    profit: null,
    decisions: decisions.map((correct): ReviewDecision => ({
      hand: 0,
      cards: opening.cards.map(card),
      dealer: card(opening.dealer),
      chosen: correct ? "stand" : "hit",
      recommended: "stand",
      explanation: "",
      correct,
      scored: true,
    })),
  }));
  return session;
}

const hard16 = { cards: [10, 6] as [number, number], dealer: 10 };

it("marks a cell mastered after five attempts at 80% or better with the last attempt correct", () => {
  const session = journal([[true], [true], [true], [true], [true]], hard16);
  const coverage = chartCoverage([session], session.config.rules);
  expect(coverage).toEqual({
    "hard:16:10": {
      decisions: 5,
      correct: 5,
      needsReview: false,
      mastered: true,
    },
  });
  expect(reviewDueSituations(coverage, session.config.rules)).toEqual([]);
});

it("keeps cells below the attempt or accuracy thresholds due for review", () => {
  const fewAttempts = journal([[true], [true], [true], [true]], hard16, {}, 10);
  const lowAccuracy = journal(
    [[true], [false], [true], [false], [true]],
    { cards: [10, 5] as [number, number], dealer: 10 },
    {},
    20,
  );
  const coverage = chartCoverage(
    [fewAttempts, lowAccuracy],
    fewAttempts.config.rules,
  );
  expect(coverage["hard:16:10"]).toEqual({
    decisions: 4,
    correct: 4,
    needsReview: false,
    mastered: false,
  });
  expect(coverage["hard:15:10"]).toEqual({
    decisions: 5,
    correct: 3,
    needsReview: false,
    mastered: false,
  });
  expect(reviewDueSituations(coverage, fewAttempts.config.rules)).toEqual([
    "hard 15 vs 10",
    "hard 16 vs 10",
  ]);
});

it("revokes mastery when the latest attempt is missed", () => {
  const session = journal(
    [[true], [true], [true], [true], [true], [false]],
    hard16,
  );
  const coverage = chartCoverage([session], session.config.rules);
  expect(coverage["hard:16:10"]).toEqual({
    decisions: 6,
    correct: 5,
    needsReview: true,
    mastered: false,
  });
  expect(reviewDueSituations(coverage, session.config.rules)).toEqual([
    "hard 16 vs 10",
  ]);
});

it("does not let a required correction retry clear review or confer mastery", () => {
  const session = journal([[false, true]], hard16, {
    feedback_mode: "correction",
  });
  const coverage = chartCoverage([session], session.config.rules);
  expect(coverage["hard:16:10"]).toEqual({
    decisions: 2,
    correct: 1,
    needsReview: true,
    mastered: false,
  });
});

it("formats pair and soft due situations like trainer opening misses", () => {
  const pairs = journal([[false]], {
    cards: [8, 8] as [number, number],
    dealer: 6,
  });
  const soft = journal(
    [[false]],
    { cards: [11, 6] as [number, number], dealer: 2 },
    {},
    20,
  );
  const coverage = chartCoverage([pairs, soft], pairs.config.rules);
  expect(reviewDueSituations(coverage, pairs.config.rules)).toEqual([
    "pair 16 vs 6",
    "soft 17 vs 2",
  ]);
});

it("formats pair aces with the trainer total of 12, not 22", () => {
  const session = journal([[false]], {
    cards: [11, 11] as [number, number],
    dealer: 2,
  });
  const coverage = chartCoverage([session], session.config.rules);
  expect(reviewDueSituations(coverage, session.config.rules)).toEqual([
    "pair 12 vs 2",
  ]);
});

it("classifies pairs as hard or soft when splitting is disabled", () => {
  const config = { rules: { max_splits: 0 } };
  const eights = journal(
    [[true]],
    { cards: [8, 8] as [number, number], dealer: 6 },
    config,
    10,
  );
  const aces = journal(
    [[true]],
    { cards: [11, 11] as [number, number], dealer: 2 },
    config,
    20,
  );
  const coverage = chartCoverage([eights, aces], eights.config.rules);
  expect(reviewDueSituations(coverage, eights.config.rules)).toEqual([
    "hard 16 vs 6",
    "soft 12 vs 2",
  ]);
});

it("ignores cells recorded under different table rules", () => {
  const session = journal([[false]], hard16);
  const otherRules = {
    ...session.config.rules,
    dealer_hits_soft_17: !session.config.rules.dealer_hits_soft_17,
  };
  expect(chartCoverage([session], otherRules)).toEqual({});
  expect(
    reviewDueSituations(chartCoverage([session], otherRules), otherRules),
  ).toEqual([]);
});
