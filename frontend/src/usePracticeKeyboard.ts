import { useEffect } from "react";
import type { RefObject } from "react";
import type { Overlay, StudioMode } from "./app-types";
import type { Action } from "./engine/types";

/** Global practice shortcuts; suppressed while overlays or simulation are open. */
export function usePracticeKeyboard({
  overlay,
  hasState,
  mode,
  busyRef,
  perform,
  endSession,
  onOverlay,
  onClearChartMatchup,
}: {
  overlay: Overlay;
  hasState: boolean;
  mode: StudioMode;
  busyRef: RefObject<boolean>;
  perform: (action: Action | "next") => Promise<void>;
  endSession: () => void;
  onOverlay: (overlay: Exclude<Overlay, null>) => void;
  onClearChartMatchup: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.repeat ||
        busyRef.current
      )
        return;
      const target = event.target as HTMLElement;
      if (target.closest("select,input,textarea,[contenteditable]")) return;
      const key = event.key.toLowerCase();
      if (overlay) {
        if (overlay === "summary" && key === "q") {
          event.preventDefault();
          endSession();
        }
        return;
      }
      if (
        (key === "enter" || key === " ") &&
        target.closest("button,a,summary")
      )
        return;
      if (key === "?" || (hasState && ["t", "v", "q"].includes(key))) {
        event.preventDefault();
        if (key === "t") onClearChartMatchup();
        onOverlay(
          key === "?"
            ? "help"
            : key === "t"
              ? "chart"
              : key === "v"
                ? "stats"
                : "summary",
        );
        return;
      }
      if (mode === "simulation") return;
      const shortcuts: Record<string, Action | "next"> = {
        h: "hit",
        s: "stand",
        d: "double",
        p: "split",
        r: "surrender",
        enter: "next",
      };
      const action = shortcuts[key];
      if (action) {
        event.preventDefault();
        void perform(action);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [
    overlay,
    hasState,
    perform,
    endSession,
    mode,
    onOverlay,
    onClearChartMatchup,
  ]);
}
