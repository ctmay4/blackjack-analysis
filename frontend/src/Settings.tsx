import { useState } from "react";
import type { FormEvent } from "react";
import { targetLabel } from "./engine/practice-target";
import type { Config } from "./engine/session-types";
import { feedbackNames, practiceNames } from "./practice-labels";
import { matchingRulePreset, rulePresets } from "./rule-presets";

export default function Settings({
  initial,
  existing,
  busy,
  onSubmit,
}: {
  initial: Config;
  existing: boolean;
  busy: boolean;
  onSubmit: (config: Config) => void;
}) {
  const [config, setConfig] = useState<Config>(() => structuredClone(initial));
  const [confirming, setConfirming] = useState(false);
  const change = <K extends keyof Config>(key: K, value: Config[K]) => {
    setConfirming(false);
    setConfig((old) => {
      const updated = { ...old, [key]: value };
      if (key === "practice" && value !== "targeted") delete updated.target;
      return updated;
    });
  };
  const rule = <K extends keyof Config["rules"]>(
    key: K,
    value: Config["rules"][K],
  ) => {
    setConfirming(false);
    setConfig((old) => ({ ...old, rules: { ...old.rules, [key]: value } }));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (existing && !confirming) {
      setConfirming(true);
      return;
    }
    onSubmit(config);
  };
  return (
    <form onSubmit={submit}>
      <p className="dialog-intro">
        {existing
          ? "Choose your next focus. Starting a new session saves the current session to history, then resets the hands, bankroll, and statistics."
          : "Choose what to practice and when to see feedback."}
      </p>
      <fieldset disabled={busy} className="settings-fields">
        <label className="field">
          Practice focus
          <select
            value={config.practice}
            onChange={(event) =>
              change("practice", event.target.value as Config["practice"])
            }
          >
            {Object.entries(practiceNames)
              .filter(([value]) => value !== "targeted" || config.target)
              .map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
          </select>
        </label>
        {config.target && (
          <p className="form-note">
            Drill target: {targetLabel(config.target)}. Select another cell in
            the strategy chart to change it.
          </p>
        )}
        <label className="field">
          Feedback mode
          <select
            value={config.feedback_mode}
            onChange={(event) =>
              change(
                "feedback_mode",
                event.target.value as Config["feedback_mode"],
              )
            }
          >
            {Object.entries(feedbackNames).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="field-grid">
          <label className="field">
            Starting bankroll
            <input
              type="number"
              min="0.01"
              max="1000000000"
              step="0.01"
              required
              value={config.bankroll}
              onChange={(event) =>
                change("bankroll", Number(event.target.value))
              }
            />
          </label>
          <label className="field">
            Wager
            <input
              type="number"
              min="0.01"
              max="1000000"
              step="0.01"
              required
              value={config.bet}
              onChange={(event) => change("bet", Number(event.target.value))}
            />
          </label>
        </div>
        <label className="field">
          <span id="rule-preset-label">Rule preset</span>
          <select
            value={matchingRulePreset(config.rules)?.id ?? "custom"}
            aria-labelledby="rule-preset-label"
            aria-describedby="rule-preset-note"
            onChange={(event) => {
              const preset = rulePresets.find(
                (item) => item.id === event.target.value,
              );
              if (preset) change("rules", { ...preset.rules });
            }}
          >
            <option value="custom" disabled>
              Custom rules
            </option>
            {rulePresets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
        </label>
        <p className="form-note" id="rule-preset-note">
          Presets replace all table rules: double after split, up to 3 splits,
          re-split aces, one card on split aces, and shuffle at 25% remaining.
          Blackjack pays 3:2. Edit Table rules below to customize. Strategy
          tables target multi-deck play, not dedicated single-deck strategy.
        </p>
        <details open={config.practice === "surrender" ? true : undefined}>
          <summary>Table rules</summary>
          <label className="field">
            Dealer behavior
            <select
              value={String(config.rules.dealer_hits_soft_17)}
              onChange={(event) =>
                rule("dealer_hits_soft_17", event.target.value === "true")
              }
            >
              <option value="false">Stand on soft 17</option>
              <option value="true">Hit on soft 17</option>
            </select>
          </label>
          <div className="field-grid">
            <label className="field">
              Decks
              <select
                value={config.rules.decks}
                onChange={(event) => rule("decks", Number(event.target.value))}
              >
                {Array.from({ length: 8 }, (_, index) => index + 1).map(
                  (value) => (
                    <option key={value}>{value}</option>
                  ),
                )}
              </select>
            </label>
            <label className="field">
              Maximum splits
              <select
                value={config.rules.max_splits}
                onChange={(event) =>
                  rule("max_splits", Number(event.target.value))
                }
              >
                {[0, 1, 2, 3].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="field">
            Shoe fraction remaining before shuffle
            <input
              type="number"
              min="0.01"
              max="0.99"
              step="0.01"
              required
              value={config.rules.penetration}
              onChange={(event) =>
                rule("penetration", Number(event.target.value))
              }
            />
          </label>
          {(
            [
              ["allow_surrender", "Late surrender"],
              ["double_after_split", "Double after split"],
              ["resplit_aces", "Re-split aces"],
              ["one_card_on_split_aces", "One card on split aces"],
            ] as const
          ).map(([key, label]) => (
            <label className="checkbox-field" key={key}>
              <input
                type="checkbox"
                checked={config.rules[key]}
                onChange={(event) => rule(key, event.target.checked)}
              />
              {label}
            </label>
          ))}
        </details>
        {config.practice === "surrender" && !config.rules.allow_surrender && (
          <p className="form-warning" role="status">
            Enable late surrender above to practice surrender.
          </p>
        )}
        {confirming && (
          <p className="confirmation" role="status">
            Ready to start fresh? Your current session will be saved to history
            and replaced. Ended sessions cannot be resumed.
          </p>
        )}
        <button
          className="button primary full-width"
          disabled={
            busy ||
            (config.practice === "surrender" && !config.rules.allow_surrender)
          }
        >
          {busy
            ? "Starting…"
            : !existing
              ? "Start custom practice →"
              : confirming
                ? "Confirm new session"
                : "Start new session"}
        </button>
      </fieldset>
      <p className="form-note">
        Saved in this browser. Refreshing resumes your hand; ending a session
        saves it to history. Clearing site data removes all progress. Wagers
        aren’t capped by your virtual bankroll.
      </p>
    </form>
  );
}
