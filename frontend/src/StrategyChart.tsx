import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import type { ChartCoverage } from "./chart-coverage";
import { chartName, chartNames, controls } from "./practice-labels";
import { chartTarget, targetKey, targetLabel } from "./engine/practice-target";
import type { PracticeTarget } from "./engine/practice-target";
import type { ChartSection } from "./engine/session-types";

function moveChartFocus(event: ReactKeyboardEvent<HTMLButtonElement>) {
  const steps: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -10,
    ArrowDown: 10,
  };
  if (
    !Object.hasOwn(steps, event.key) &&
    event.key !== "Home" &&
    event.key !== "End"
  )
    return;
  event.preventDefault();
  const cells = Array.from(
    event.currentTarget
      .closest("table")!
      .querySelectorAll<HTMLButtonElement>(".chart-cell"),
  );
  const current = cells.indexOf(event.currentTarget);
  const next =
    event.key === "Home"
      ? current - (current % 10)
      : event.key === "End"
        ? current - (current % 10) + 9
        : current + steps[event.key];
  cells[Math.max(0, Math.min(cells.length - 1, next))]?.focus();
}

export default function StrategyChart({
  chart,
  chartSection,
  onChartSectionChange,
  showCoverage,
  onToggleCoverage,
  coverage,
  coverageError,
  chartMatchup,
  chartCursor,
  busy,
  onCursorChange,
  onSelect,
}: {
  chart: ChartSection[];
  chartSection: string;
  onChartSectionChange: (name: string) => void;
  showCoverage: boolean;
  onToggleCoverage: (checked: boolean) => void;
  coverage: ChartCoverage | null;
  coverageError: boolean;
  chartMatchup: PracticeTarget | null;
  chartCursor: Record<string, number>;
  busy: boolean;
  onCursorChange: (section: string, position: number) => void;
  onSelect: (target: PracticeTarget, label: string | null) => void;
}) {
  return (
    <>
      <div className="chart-legend">
        {controls.map((control) => (
          <span key={control.action}>
            <b className={`chart-${control.action}`}>
              {control.action === "split"
                ? "P"
                : control.action === "surrender"
                  ? "R"
                  : control.key}
            </b>
            {control.label}
          </span>
        ))}
      </div>
      <div className="chart-tools">
        <div role="tablist" aria-label="Hand type">
          {chartNames.map((name) => (
            <button
              key={name}
              id={`chart-tab-${name}`}
              className="button secondary"
              role="tab"
              aria-selected={chartSection === name}
              aria-controls={`chart-panel-${name}`}
              tabIndex={chartSection === name ? 0 : -1}
              onClick={() => onChartSectionChange(name)}
              onKeyDown={(event) => {
                const index = chartNames.indexOf(name);
                const next = {
                  ArrowLeft: (index + 2) % 3,
                  ArrowRight: (index + 1) % 3,
                  Home: 0,
                  End: 2,
                }[event.key];
                if (next === undefined) return;
                event.preventDefault();
                onChartSectionChange(chartNames[next]);
                document
                  .getElementById(`chart-tab-${chartNames[next]}`)
                  ?.focus();
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <label className="chart-coverage-toggle">
          <input
            type="checkbox"
            checked={showCoverage}
            onChange={(event) => {
              onToggleCoverage(event.target.checked);
            }}
          />
          Practice coverage
        </label>
      </div>
      {showCoverage && (
        <p className="chart-coverage-note" role="status">
          {coverageError
            ? "Practice coverage is unavailable. You can still use the strategy chart."
            : !coverage
              ? "Loading practice coverage…"
              : "○ Unseen · ✓ Practiced · ★ Mastered · ! Needs review. Counts use retained, scored opening decisions with these table rules. Mastered means at least 5 attempts, at least 80% correct, and the last attempt correct. The last opening attempt determines review status; a required retry does not clear a miss. Cells that are not mastered yet are included in Frequently missed practice."}
        </p>
      )}
      {chartMatchup && chartSection === chartName[chartMatchup.kind] && (
        <p className="chart-matchup">
          From your feedback: {targetLabel(chartMatchup)}
        </p>
      )}
      {chart.map((section) => (
        <div
          key={section.name}
          role="tabpanel"
          id={`chart-panel-${section.name}`}
          aria-labelledby={`chart-tab-${section.name}`}
          hidden={section.name !== chartSection}
        >
          {section.name === chartSection && (
            <div
              className="chart-scroll"
              role="region"
              aria-label={`${section.name} strategy chart`}
              tabIndex={0}
            >
              <table className="strategy-chart">
                <caption>
                  {section.name} — player hand versus dealer upcard
                </caption>
                <thead>
                  <tr>
                    <th scope="col">You</th>
                    {[2, 3, 4, 5, 6, 7, 8, 9, 10, "A"].map((value) => (
                      <th scope="col" key={value}>
                        {value}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {section.rows.map((row, rowIndex) => (
                    <tr key={row.label}>
                      <th scope="row">{row.label}</th>
                      {row.actions.map((action, index) => {
                        const target = chartTarget(
                          section.name,
                          row.label,
                          index + 2,
                        );
                        const key = targetKey(target);
                        const highlighted =
                          chartMatchup && key === targetKey(chartMatchup);
                        const cell = showCoverage ? coverage?.[key] : null;
                        const status = !cell
                          ? "Unseen"
                          : cell.needsReview
                            ? "Needs review"
                            : cell.mastered
                              ? "Mastered"
                              : "Practiced";
                        const annotate = showCoverage && coverage !== null;
                        return (
                          <td
                            key={index}
                            className={`chart-${action}`}
                            title={
                              annotate
                                ? `${status}: ${cell?.correct ?? 0} correct out of ${cell?.decisions ?? 0} decisions`
                                : action
                            }
                          >
                            <button
                              type="button"
                              className="chart-cell"
                              data-matchup={highlighted ? "" : undefined}
                              aria-description={
                                annotate
                                  ? `${status}. ${cell?.correct ?? 0} correct out of ${cell?.decisions ?? 0} decisions.`
                                  : undefined
                              }
                              disabled={busy}
                              tabIndex={
                                (chartCursor[section.name] ?? 0) ===
                                rowIndex * 10 + index
                                  ? 0
                                  : -1
                              }
                              onFocus={() =>
                                onCursorChange(
                                  section.name,
                                  rowIndex * 10 + index,
                                )
                              }
                              onKeyDown={moveChartFocus}
                              aria-label={`Practice ${targetLabel(target)}: ${action}`}
                              onClick={(event) =>
                                onSelect(
                                  target,
                                  event.currentTarget.getAttribute(
                                    "aria-label",
                                  ),
                                )
                              }
                            >
                              {action === "split"
                                ? "P"
                                : action === "surrender"
                                  ? "R"
                                  : action[0].toUpperCase()}
                              {annotate && (
                                <span
                                  className="cell-coverage"
                                  data-status={
                                    !cell
                                      ? "unseen"
                                      : cell.needsReview
                                        ? "review"
                                        : cell.mastered
                                          ? "mastered"
                                          : "practiced"
                                  }
                                  aria-hidden="true"
                                >
                                  {cell
                                    ? `${cell.needsReview ? "!" : cell.mastered ? "★" : "✓"} ${cell.decisions}`
                                    : "○"}
                                </span>
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
    </>
  );
}
