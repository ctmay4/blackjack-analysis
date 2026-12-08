import { useState } from "react";
import { defaults } from "./engine/session-config";
import type { Config } from "./engine/session-types";
import Settings from "./Settings";

export default function SetupOptions({
  busy,
  onSubmit,
}: {
  busy: boolean;
  onSubmit: (config: Config) => void;
}) {
  const [customizing, setCustomizing] = useState(false);
  return (
    <>
      <p className="dialog-intro" id="quick-start-defaults">
        Recommended: all hands, immediate feedback, and a six-deck table. All
        money is virtual.
      </p>
      <button
        className="button primary full-width"
        aria-describedby="quick-start-defaults"
        disabled={busy}
        onClick={() => onSubmit(defaults)}
      >
        {busy ? "Starting…" : "Start practice →"}
      </button>
      <div className="setup-customize">
        <button
          type="button"
          className="text-button setup-customize-toggle"
          aria-expanded={customizing}
          aria-controls="setup-custom-settings"
          onClick={() => setCustomizing(!customizing)}
        >
          Customize practice
        </button>
        <div id="setup-custom-settings" hidden={!customizing}>
          <Settings
            initial={defaults}
            existing={false}
            busy={busy}
            onSubmit={onSubmit}
          />
        </div>
      </div>
      {!customizing && (
        <p className="form-note">
          Saved in this browser. Refreshing resumes your hand.
        </p>
      )}
    </>
  );
}
