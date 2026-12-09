import { expect, it } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { IndexedDbSessionStore } from "./session-store";
import { SessionController } from "./session-controller";
import {
  defaultAdvancedProgress,
  parseAdvancedProgress,
  withAdvancedScore,
} from "./advanced-progress";
import type { AdvancedProgress } from "./advanced-progress";

function setup() {
  let id = 0;
  const factory = new IDBFactory();
  const store = new IndexedDbSessionStore(factory);
  const otherStore = new IndexedDbSessionStore(factory);
  const entropy = {
    seed: () => 10,
    id: () => `test-${++id}`,
  };
  return {
    store,
    controller: new SessionController(store, entropy),
    other: new SessionController(otherStore, entropy),
  };
}

const withRamp =
  (ramp: number[]) =>
  (progress: AdvancedProgress): AdvancedProgress => ({
    ...progress,
    settings: { ...progress.settings, ramp },
  });

it("persists scores and settings across reloads and tabs without touching the active session", async () => {
  const { controller, other } = setup();
  expect(await controller.loadAdvancedProgress()).toEqual(
    defaultAdvancedProgress(),
  );
  const initial = await controller.start({});
  const activeBefore = await controller.load();

  await controller.updateAdvancedProgress((progress) =>
    withAdvancedScore(progress, "betSizing", true),
  );
  const updated = await other.updateAdvancedProgress(withRamp([2, 3, 5, 7, 9]));
  expect(updated.scores.betSizing).toEqual({ correct: 1, total: 1 });
  expect(updated.settings.ramp).toEqual([2, 3, 5, 7, 9]);

  // A stale instance merging only scores must not erase the other tab's ramp.
  const scored = await controller.updateAdvancedProgress((progress) =>
    withAdvancedScore(progress, "deviations", false),
  );
  expect(scored.settings.ramp).toEqual([2, 3, 5, 7, 9]);
  expect(scored.scores).toMatchObject({
    betSizing: { correct: 1, total: 1 },
    deviations: { correct: 0, total: 1 },
  });
  await other.load();
  expect(await other.loadAdvancedProgress()).toEqual(scored);
  expect(await controller.load()).toEqual(activeBefore);
  expect(await controller.load()).toEqual(initial);
});

it("serializes concurrent score updates from two tabs without losing either", async () => {
  const { controller, other } = setup();
  await Promise.all([
    controller.updateAdvancedProgress((progress) =>
      withAdvancedScore(progress, "runningCount", true),
    ),
    other.updateAdvancedProgress((progress) =>
      withAdvancedScore(progress, "runningCount", false),
    ),
  ]);
  expect((await controller.loadAdvancedProgress()).scores.runningCount).toEqual(
    { correct: 1, total: 2 },
  );
});

it("rejects an invalid update and leaves the stored record unchanged", async () => {
  const { store, controller } = setup();
  await controller.updateAdvancedProgress((progress) =>
    withAdvancedScore(progress, "trueCount", true),
  );
  const before = await store.readAdvanced();
  await expect(
    controller.updateAdvancedProgress(withRamp([9, 1, 1, 1, 1])),
  ).rejects.toMatchObject({ code: "invalid" });
  expect(await store.readAdvanced()).toEqual(before);
});

it("keeps corrupt or future advanced data from blocking practice, and resets it explicitly", async () => {
  const { store, controller } = setup();
  await controller.start({});
  await store.change((value) => ({
    value,
    result: null,
    advanced: { version: 1, scores: { betSizing: { correct: 9, total: 1 } } },
  }));
  await expect(controller.loadAdvancedProgress()).rejects.toMatchObject({
    code: "corrupt",
  });
  expect(await controller.load()).not.toBeNull();
  await expect(
    controller.updateAdvancedProgress((progress) =>
      withAdvancedScore(progress, "betSizing", true),
    ),
  ).rejects.toMatchObject({ code: "corrupt" });

  await controller.resetAdvancedProgress();
  expect(await controller.loadAdvancedProgress()).toEqual(
    defaultAdvancedProgress(),
  );

  await store.change((value) => ({
    value,
    result: null,
    advanced: { version: 99 },
  }));
  await expect(controller.loadAdvancedProgress()).rejects.toMatchObject({
    code: "unsupported",
  });
  expect(await controller.load()).not.toBeNull();
  await controller.resetAdvancedProgress();
  expect(parseAdvancedProgress(await store.readAdvanced())).toEqual(
    defaultAdvancedProgress(),
  );
});

it("preserves advanced progress when history is cleared or a session is discarded", async () => {
  const { controller } = setup();
  const state = await controller.start({});
  await controller.updateAdvancedProgress((progress) =>
    withAdvancedScore(progress, "betSizing", false),
  );
  await controller.clearHistory();
  expect((await controller.loadAdvancedProgress()).scores.betSizing).toEqual({
    correct: 0,
    total: 1,
  });
  expect(await controller.load()).toEqual(state);

  await controller.discardSavedSession();
  expect((await controller.loadAdvancedProgress()).scores.betSizing).toEqual({
    correct: 0,
    total: 1,
  });
});

it("includes advanced progress in backups only when a record exists", async () => {
  const { controller } = setup();
  const empty = JSON.parse(await controller.backup());
  expect(empty).not.toHaveProperty("advancedProgress");

  await controller.start({});
  await controller.updateAdvancedProgress((progress) => ({
    ...withAdvancedScore(progress, "trueCount", true),
    settings: {
      ...progress.settings,
      tab: "true-count",
      simulation: {
        ...progress.settings.simulation,
        seed: 123,
        rounds: 2000,
        prediction: "stand",
      },
    },
  }));
  const backup = JSON.parse(await controller.backup());
  expect(backup.advancedProgress.version).toBe(1);
  expect(parseAdvancedProgress(backup.advancedProgress)).toEqual(
    await controller.loadAdvancedProgress(),
  );
});

it("restores advanced progress from a backup, replacing current values", async () => {
  const { controller } = setup();
  await controller.updateAdvancedProgress((progress) =>
    withAdvancedScore(progress, "runningCount", true),
  );
  const backup = await controller.backup();
  await controller.updateAdvancedProgress((progress) =>
    withAdvancedScore(progress, "runningCount", false),
  );
  await controller.restoreBackup(backup);
  expect((await controller.loadAdvancedProgress()).scores.runningCount).toEqual(
    { correct: 1, total: 1 },
  );
});

it("restores older backups without advanced progress and clears saved progress", async () => {
  const { controller } = setup();
  await controller.start({});
  await controller.updateAdvancedProgress((progress) =>
    withAdvancedScore(progress, "betSizing", true),
  );
  const old = JSON.parse(await controller.backup());
  delete old.advancedProgress;
  await controller.restoreBackup(JSON.stringify(old));
  expect(await controller.load()).not.toBeNull();
  expect(await controller.loadAdvancedProgress()).toEqual(
    defaultAdvancedProgress(),
  );
});

it("rejects invalid backup advanced progress without changing any storage", async () => {
  const { store, controller } = setup();
  await controller.start({});
  await controller.updateAdvancedProgress((progress) =>
    withAdvancedScore(progress, "betSizing", true),
  );
  const raw = await controller.backup();
  const beforeActive = await store.read();
  const beforeAdvanced = await store.readAdvanced();
  const mutations: ((backup: any) => void)[] = [
    (b) => (b.advancedProgress = null),
    (b) => (b.advancedProgress.version = 99),
    (b) => (b.advancedProgress.scores.betSizing.correct = 99),
    (b) => (b.advancedProgress.settings.ramp = [1, 1, 1, 1, 0]),
    (b) => (b.advancedProgress.settings.simulation.rounds = 1234),
  ];
  for (const mutate of mutations) {
    const backup = JSON.parse(raw);
    mutate(backup);
    await expect(
      controller.restoreBackup(JSON.stringify(backup)),
    ).rejects.toThrow();
    expect(await store.readAdvanced()).toEqual(beforeAdvanced);
    expect(await store.read()).toEqual(beforeActive);
  }
});

it("refuses a backup while stored advanced progress is corrupt", async () => {
  const { store, controller } = setup();
  await controller.start({});
  await store.change((value) => ({
    value,
    result: null,
    advanced: { version: 1, broken: true },
  }));
  const before = await store.read();
  await expect(controller.backup()).rejects.toMatchObject({
    code: "corrupt",
  });
  expect(await store.read()).toEqual(before);
});
