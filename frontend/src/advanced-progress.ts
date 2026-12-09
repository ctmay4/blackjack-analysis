import { z } from "zod";
import {
  defaultRamp,
  defaultSimulationRules,
  validateRamp,
} from "./advanced-practice";
import type { Rules } from "./engine/types";

/** Versioned, bounded progress kept separately from the active session. */
export type AdvancedExercise =
  "runningCount" | "trueCount" | "betSizing" | "deviations";
export interface ExerciseScore {
  correct: number;
  total: number;
}
export type AdvancedTab =
  "running-count" | "true-count" | "bet" | "deviation" | "ev";
export type SimulationPrediction = "uncertain" | "basic" | "stand";
export interface AdvancedSettings {
  tab: AdvancedTab;
  ramp: number[];
  simulation: {
    seed: number;
    rounds: number;
    prediction: SimulationPrediction;
    rules: Rules;
  };
}
export interface AdvancedProgress {
  scores: Record<AdvancedExercise, ExerciseScore>;
  settings: AdvancedSettings;
}

const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const score = z
  .strictObject({ correct: count, total: count })
  .refine((value) => value.correct <= value.total);
const rules = z.strictObject({
  decks: z.union([z.literal(2), z.literal(4), z.literal(6), z.literal(8)]),
  penetration: z.number().min(0.1).max(0.5),
  dealer_hits_soft_17: z.boolean(),
  allow_surrender: z.boolean(),
  double_after_split: z.boolean(),
  max_splits: z.number().int().min(0).max(3),
  resplit_aces: z.boolean(),
  one_card_on_split_aces: z.boolean(),
});
const ramp = z
  .array(z.number().int().min(1).max(100))
  .length(5)
  .refine((value) => {
    try {
      validateRamp(value);
      return true;
    } catch {
      return false;
    }
  });
const schema = z.strictObject({
  version: z.literal(1),
  scores: z.strictObject({
    runningCount: score,
    trueCount: score,
    betSizing: score,
    deviations: score,
  }),
  settings: z.strictObject({
    tab: z.enum(["running-count", "true-count", "bet", "deviation", "ev"]),
    ramp,
    simulation: z.strictObject({
      seed: z.number().int().min(0).max(0xffffffff),
      rounds: z
        .number()
        .int()
        .min(1000)
        .max(10000)
        .refine((value) => value % 50 === 0),
      prediction: z.enum(["uncertain", "basic", "stand"]),
      rules,
    }),
  }),
});
export type StoredAdvancedProgress = z.infer<typeof schema>;

export class AdvancedProgressFailure extends Error {
  constructor(
    public code: "corrupt" | "unsupported",
    message: string,
  ) {
    super(message);
  }
}

const zeroScore = (): ExerciseScore => ({ correct: 0, total: 0 });

export function defaultAdvancedProgress(): AdvancedProgress {
  return {
    scores: {
      runningCount: zeroScore(),
      trueCount: zeroScore(),
      betSizing: zeroScore(),
      deviations: zeroScore(),
    },
    settings: {
      tab: "bet",
      ramp: [...defaultRamp],
      simulation: {
        seed: 42,
        rounds: 1000,
        prediction: "uncertain",
        rules: { ...defaultSimulationRules },
      },
    },
  };
}

/** A missing record is the pre-persistence state and restores as defaults. */
export function parseAdvancedProgress(
  value: unknown | null | undefined,
): AdvancedProgress {
  if (value === null || value === undefined) return defaultAdvancedProgress();
  if (
    value &&
    typeof value === "object" &&
    "version" in value &&
    value.version !== 1
  )
    throw new AdvancedProgressFailure(
      "unsupported",
      "Saved advanced practice uses an unsupported version. It has not been changed.",
    );
  try {
    const parsed = schema.parse(value);
    return { scores: parsed.scores, settings: parsed.settings };
  } catch {
    throw new AdvancedProgressFailure(
      "corrupt",
      "Saved advanced practice could not be read. It has not been changed. Reset saved advanced progress explicitly to recover; active practice is unaffected.",
    );
  }
}

export function storedAdvancedProgress(
  value: AdvancedProgress,
): StoredAdvancedProgress {
  return schema.parse({ version: 1, ...value });
}

export function withAdvancedScore(
  progress: AdvancedProgress,
  exercise: AdvancedExercise,
  correct: boolean,
): AdvancedProgress {
  const score = progress.scores[exercise];
  if (score.total >= Number.MAX_SAFE_INTEGER)
    throw new Error("Advanced practice score is out of range.");
  return {
    ...progress,
    scores: {
      ...progress.scores,
      [exercise]: {
        total: score.total + 1,
        correct: score.correct + Number(correct),
      },
    },
  };
}
