import type { Action } from "./engine/types";
import type { Config } from "./engine/session-types";

/** Display labels and action metadata shared by practice and the chart. */
export const practiceNames: Record<Config["practice"], string> = {
  all: "All hands",
  hard: "Hard hands",
  soft: "Soft hands",
  pair: "Pairs",
  surrender: "Surrender",
  missed: "Frequently missed",
  targeted: "Chart drill",
};
export const feedbackNames = {
  immediate: "Immediate feedback",
  correction: "Require correction",
  delayed: "After the round",
};
export const controls: { action: Action; label: string; key: string }[] = [
  { action: "hit", label: "Hit", key: "H" },
  { action: "stand", label: "Stand", key: "S" },
  { action: "double", label: "Double", key: "D" },
  { action: "split", label: "Split", key: "P" },
  { action: "surrender", label: "Surrender", key: "R" },
];
export const chartNames = ["Hard", "Soft", "Pairs"];
export const chartName = { hard: "Hard", soft: "Soft", pair: "Pairs" } as const;
