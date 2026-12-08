export default function Help() {
  return (
    <>
      <div className="shortcut-list">
        {[
          ["Hit", "H"],
          ["Stand", "S"],
          ["Double down", "D"],
          ["Split", "P"],
          ["Surrender, when available", "R"],
          ["Next hand", "Enter"],
          ["Strategy chart", "T"],
          ["Session progress", "V"],
          ["Session summary / end session", "Q"],
          ["Help", "?"],
          ["Close overlay", "Esc"],
        ].map(([label, key]) => (
          <div key={key}>
            <span>{label}</span>
            <kbd>{key}</kbd>
          </div>
        ))}
      </div>
      <p className="form-note">
        Immediate feedback plays your choice, even if it’s incorrect.
        Require-correction mode asks you to retry instead. Delayed mode scores
        decisions only after the round ends. Charts remain available as an
        explicit reference in every mode. Press Q to open your summary, then Q
        again to end the session. Escape returns to practice without ending it.
      </p>
    </>
  );
}
