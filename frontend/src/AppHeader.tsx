import type { Overlay, StudioMode } from "./app-types";

export default function AppHeader({
  mode,
  busy,
  loading,
  showMastery,
  hasState,
  onModeChange,
  onOpen,
}: {
  mode: StudioMode;
  busy: boolean;
  loading: boolean;
  showMastery: boolean;
  hasState: boolean;
  onModeChange: (mode: StudioMode) => void;
  onOpen: (overlay: Overlay, opener: HTMLElement) => void;
}) {
  return (
    <header className="app-header">
      <a
        className="brand"
        href={import.meta.env.BASE_URL}
        aria-label="Blackjack Studio home"
      >
        <span className="brand-mark">♠</span>
        <span>
          blackjack<span className="brand-light"> / studio</span>
          <small>A LITTLE PRACTICE. A BETTER GAME.</small>
        </span>
      </a>
      <div className="header-toolbar">
        <div className="app-modes" role="group" aria-label="Studio mode">
          {(
            [
              ["practice", "Hand practice"],
              ["simulation", "Simulation"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              className="button secondary"
              aria-pressed={mode === id}
              disabled={busy || loading}
              onClick={() => onModeChange(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {showMastery && (
          <>
            <button
              className="button secondary"
              disabled={busy || loading}
              onClick={(event) => onOpen("mastery", event.currentTarget)}
              aria-label="Mastery exercises"
            >
              <span>
                Mastery<span className="mastery-long"> exercises</span>
              </span>
            </button>
          </>
        )}
        <nav aria-label="Tools">
          <button
            className="icon-button labeled-tool"
            onClick={(event) => onOpen("advanced", event.currentTarget)}
            aria-label="Open advanced practice"
            title="Advanced practice"
          >
            <span aria-hidden="true">∑</span> <span>Advanced</span>
          </button>
          <button
            className="icon-button labeled-tool"
            disabled={busy || loading}
            onClick={(event) => onOpen("history", event.currentTarget)}
            aria-label="Open saved history"
            title="Saved history"
          >
            <span aria-hidden="true">↶</span> <span>History</span>
          </button>
          <button
            className="icon-button"
            onClick={(event) => onOpen("help", event.currentTarget)}
            aria-label="Open help"
          >
            ?
          </button>
          <button
            className="icon-button"
            disabled={!hasState || busy}
            onClick={(event) => onOpen("settings", event.currentTarget)}
            aria-label="Open session settings"
          >
            ⚙
          </button>
        </nav>
      </div>
    </header>
  );
}
