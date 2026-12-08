/** App-shell navigation state shared by App and its extracted views. */
export type Overlay =
  | "settings"
  | "chart"
  | "drill"
  | "stats"
  | "help"
  | "summary"
  | "history"
  | "mastery"
  | "timed"
  | "advanced"
  | null;
export type StudioMode = "practice" | "simulation";
