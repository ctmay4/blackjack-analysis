import { expect, it } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { IndexedDbSessionStore } from "./session-store";
import { SessionController } from "./session-controller";
import type { SavedSession } from "./session-controller";
import { TrainerSession } from "./engine/trainer";

function setup() {
  const store = new IndexedDbSessionStore(new IDBFactory());
  let id = 0;
  const controller = new SessionController(store, {
    seed: () => 10,
    id: () => `drill-${++id}`,
  });
  const trainer = async () =>
    TrainerSession.restore(((await store.read()) as SavedSession).trainer);
  return { store, controller, trainer };
}
function situation(session: TrainerSession) {
  const r = session.recommendation!;
  return `${r.handKind} ${r.playerTotal} vs ${r.dealerCard === 11 ? "A" : r.dealerCard}`;
}
async function playCorrectRound(
  controller: SessionController,
  trainer: () => Promise<TrainerSession>,
  state: Awaited<ReturnType<SessionController["start"]>>,
) {
  while (state.status !== "complete") {
    state = await controller.choose(
      state,
      (await trainer()).recommendation!.action,
    );
  }
  return state;
}

it("drills archived opening mistakes without importing scores, and resumes deterministically", async () => {
  const { store, controller, trainer } = setup();
  const initial = await controller.start({});
  const original = await trainer();
  const key = situation(original);
  const wrong = original.availableActions.find(
    (action) => action !== original.recommendation!.action,
  )!;
  await controller.end(await controller.choose(initial, wrong));
  let state = await controller.start({ practice: "missed" });
  expect(situation(await trainer())).toBe(key);
  expect(state.stats.decisions).toBe(0);
  expect(state.stats.missed_situations).toEqual([]);
  expect((await trainer()).checkpoint().drillSituations).toEqual([key]);
  const reloaded = new SessionController(store);
  expect(await reloaded.load()).toEqual(state);
  for (let round = 0; round < 4; round++) {
    expect(situation(await trainer())).toBe(key);
    while (state.status !== "complete") {
      state = await controller.choose(
        state,
        (await trainer()).recommendation!.action,
      );
    }
    const expected = await trainer();
    expected.nextRound();
    state = await reloaded.choose(state, "next");
    expect((await trainer()).checkpoint()).toEqual(expected.checkpoint());
  }
  expect(state.stats.accuracy).toBe(1);
  // Deleting history does not rewrite the active drill's saved selection.
  await controller.clearHistory();
  expect((await trainer()).checkpoint().drillSituations).toEqual([key]);
  await controller.discardSavedSession();
  await controller.start({ practice: "missed" });
  expect((await trainer()).checkpoint().drillSituations).toBeUndefined();
});

it("includes the replaced session's scored opening mistakes immediately", async () => {
  const { controller, trainer } = setup();
  const initial = await controller.start({ feedback_mode: "correction" });
  const original = await trainer();
  const key = situation(original);
  const wrong = original.availableActions.find(
    (action) => action !== original.recommendation!.action,
  )!;
  const attempted = await controller.choose(initial, wrong);
  const reset = await controller.reset(attempted, { practice: "missed" });
  expect(situation(await trainer())).toBe(key);
  expect(reset.stats.decisions).toBe(0);
  expect((await controller.history()).sessions[0].stats.openingMisses).toEqual([
    [key, 1],
  ]);
});

it("does not train on unscored delayed choices or copy inherited drill targets into scores", async () => {
  const { controller, trainer } = setup();
  const initial = await controller.start({ feedback_mode: "delayed" });
  const original = await trainer();
  // Seed 10 has a non-terminal opening hit; abandon it before delayed scoring.
  const pending = await controller.choose(initial, "hit");
  expect(pending.status).toBe("player_turn");
  expect(pending.stats.decisions).toBe(0);
  expect(original.recommendation!.action).not.toBe("hit");
  await controller.end(pending);
  await controller.start({ practice: "missed" });
  expect((await trainer()).checkpoint().drillSituations).toBeUndefined();
});

it("includes correct but not-yet-mastered opening cells in missed practice", async () => {
  const { controller, trainer } = setup();
  const initial = await controller.start({});
  const original = await trainer();
  const key = situation(original);
  // A single correct opening: no opening miss, but the cell is seen and unmastered.
  await controller.end(
    await controller.choose(initial, original.recommendation!.action),
  );
  expect((await controller.history()).sessions[0].stats.openingMisses).toEqual(
    [],
  );
  const state = await controller.start({ practice: "missed" });
  expect(state.stats.decisions).toBe(0);
  expect((await trainer()).checkpoint().drillSituations).toBeUndefined();
  expect((await trainer()).checkpoint().drillTargets).toEqual([
    { kind: "soft", player: 8, dealer: 2 },
  ]);
  expect(situation(await trainer())).toBe(key);
});

it("keeps a correct pair of aces as a review-due missed target", async () => {
  const { controller, trainer } = setup();
  let state = await controller.start({
    practice: "targeted",
    target: { kind: "pair", player: 11, dealer: 2 },
  });
  expect(situation(await trainer())).toBe("pair 12 vs 2");
  state = await playCorrectRound(controller, trainer, state);
  await controller.end(state);
  await controller.start({ practice: "missed" });
  expect((await trainer()).checkpoint().drillSituations).toBeUndefined();
  expect((await trainer()).checkpoint().drillTargets).toEqual([
    { kind: "pair", player: 11, dealer: 2 },
  ]);
  const dealt = await trainer();
  expect(dealt.snapshot().hands[0].cards.map((card) => card.value)).toEqual([
    11, 11,
  ]);
  expect(dealt.snapshot().dealer_cards[0]?.value).toBe(2);
});

it("keeps an unsplittable pair as a hard review-due missed target", async () => {
  const { controller, trainer } = setup();
  let state = await controller.start({
    practice: "targeted",
    target: { kind: "pair", player: 8, dealer: 6 },
    rules: { max_splits: 0 },
  });
  expect(situation(await trainer())).toBe("hard 16 vs 6");
  state = await playCorrectRound(controller, trainer, state);
  await controller.end(state);
  await controller.start({ practice: "missed", rules: { max_splits: 0 } });
  expect((await trainer()).checkpoint().drillSituations).toBeUndefined();
  expect((await trainer()).checkpoint().drillTargets).toEqual([
    { kind: "pair", player: 8, dealer: 6 },
  ]);
  // Assert the actual opening cards: 10,6 has the same "hard 16 vs 6"
  // recommendation label but is a different chart cell.
  const dealt = await trainer();
  expect(dealt.snapshot().hands[0].cards.map((card) => card.value)).toEqual([
    8, 8,
  ]);
  expect(dealt.snapshot().dealer_cards[0]?.value).toBe(6);
});

it("excludes mastered opening cells from missed practice", async () => {
  const { controller, trainer } = setup();
  let state = await controller.start({
    practice: "targeted",
    target: { kind: "soft", player: 8, dealer: 2 },
  });
  for (let round = 0; round < 5; round++) {
    while (state.status !== "complete") {
      state = await controller.choose(
        state,
        (await trainer()).recommendation!.action,
      );
    }
    if (round < 4) state = await controller.choose(state, "next");
  }
  expect(state.stats.decisions).toBe(5);
  expect(state.stats.accuracy).toBe(1);
  await controller.end(state);
  await controller.start({ practice: "missed" });
  expect((await trainer()).checkpoint().drillSituations).toBeUndefined();
  expect((await trainer()).checkpoint().drillTargets).toBeUndefined();
});

it("ignores archived situations unreachable under the selected rules", () => {
  const session = new TrainerSession(
    { practice: "missed", rules: { max_splits: 0 } },
    {
      drillSituations: ["pair 16 vs 6"],
    },
  );
  expect(session.checkpoint().drillSituations).toBeUndefined();
});
