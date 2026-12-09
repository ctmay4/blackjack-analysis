import { describe, expect, it } from "vitest";
import {
  AdvancedProgressFailure,
  defaultAdvancedProgress,
  parseAdvancedProgress,
  storedAdvancedProgress,
  withAdvancedScore,
} from "./advanced-progress";
import { defaultRamp, defaultSimulationRules } from "./advanced-practice";

describe("advanced progress record", () => {
  it("defaults a missing record and returns fresh copies", () => {
    const first = defaultAdvancedProgress();
    first.settings.ramp[0] = 99;
    first.scores.betSizing.total = 10;
    first.settings.simulation.rules.decks = 2;
    const second = defaultAdvancedProgress();
    expect(second.settings.ramp).toEqual([...defaultRamp]);
    expect(second.scores.betSizing).toEqual({ correct: 0, total: 0 });
    expect(second.settings.simulation.rules).toEqual(defaultSimulationRules);
    expect(parseAdvancedProgress(null)).toEqual(second);
    expect(parseAdvancedProgress(undefined)).toEqual(second);
  });

  it("round trips a valid stored record", () => {
    const progress = defaultAdvancedProgress();
    progress.scores.runningCount = { correct: 3, total: 4 };
    progress.settings.tab = "true-count";
    progress.settings.ramp = [2, 3, 5, 7, 9];
    progress.settings.simulation = {
      seed: 7,
      rounds: 2500,
      prediction: "basic",
      rules: { ...defaultSimulationRules, decks: 2, penetration: 0.1 },
    };
    const stored = storedAdvancedProgress(progress);
    expect(stored.version).toBe(1);
    expect(parseAdvancedProgress(stored)).toEqual(progress);
  });

  it("increments one score once without mutating the original", () => {
    const progress = defaultAdvancedProgress();
    const next = withAdvancedScore(progress, "deviations", true);
    expect(next.scores.deviations).toEqual({ correct: 1, total: 1 });
    expect(
      withAdvancedScore(next, "deviations", false).scores.deviations,
    ).toEqual({ correct: 1, total: 2 });
    expect(progress.scores.deviations).toEqual({ correct: 0, total: 0 });
    expect(next.scores.betSizing).toEqual({ correct: 0, total: 0 });
  });

  it("rejects a future version as unsupported", () => {
    const stored = storedAdvancedProgress(defaultAdvancedProgress());
    expect(() =>
      parseAdvancedProgress({ ...stored, version: 99 }),
    ).toThrowError(
      expect.objectContaining({
        code: "unsupported",
      }) as Error,
    );
    try {
      parseAdvancedProgress({ ...stored, version: 99 });
    } catch (error) {
      expect(error).toBeInstanceOf(AdvancedProgressFailure);
    }
  });

  it.each([
    ["correct above total", (v: any) => (v.scores.betSizing.correct = 2)],
    ["negative count", (v: any) => (v.scores.trueCount.total = -1)],
    ["fractional count", (v: any) => (v.scores.deviations.total = 1.5)],
    ["decreasing ramp", (v: any) => (v.settings.ramp = [1, 2, 3, 4, 3])],
    ["short ramp", (v: any) => (v.settings.ramp = [1, 2, 3, 4])],
    ["ramp above 100", (v: any) => (v.settings.ramp[4] = 101)],
    ["unknown tab", (v: any) => (v.settings.tab = "card-counting")],
    [
      "unknown prediction",
      (v: any) => (v.settings.simulation.prediction = "always"),
    ],
    ["seed out of range", (v: any) => (v.settings.simulation.seed = 2 ** 32)],
    [
      "rounds not a block multiple",
      (v: any) => (v.settings.simulation.rounds = 1025),
    ],
    ["rounds out of range", (v: any) => (v.settings.simulation.rounds = 500)],
    [
      "unsupported decks",
      (v: any) => (v.settings.simulation.rules.decks = 6.5),
    ],
    [
      "penetration out of range",
      (v: any) => (v.settings.simulation.rules.penetration = 0.9),
    ],
    ["extra field", (v: any) => (v.unexpected = true)],
    ["missing scores", (v: any) => delete v.scores],
  ])("rejects corrupt record: %s", (_name, mutate) => {
    const stored = storedAdvancedProgress(defaultAdvancedProgress());
    mutate(stored);
    expect(() => parseAdvancedProgress(stored)).toThrowError(
      expect.objectContaining({ code: "corrupt" }) as Error,
    );
  });

  it("rejects invalid candidates without producing a stored record", () => {
    const progress = defaultAdvancedProgress();
    progress.settings.ramp = [8, 4, 2, 1, 1];
    expect(() => storedAdvancedProgress(progress)).toThrow();
  });
});
