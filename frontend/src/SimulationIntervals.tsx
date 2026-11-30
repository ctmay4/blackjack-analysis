import { simulationModes, simulationNames } from "./advanced-practice";
import type { Estimate, SimulationMode } from "./advanced-practice";

export function SimulationIntervals({
  estimates,
}: {
  estimates: Record<SimulationMode, Estimate>;
}) {
  const min = Math.min(
    0,
    ...simulationModes.map((mode) => estimates[mode].low),
  );
  const max = Math.max(
    0,
    ...simulationModes.map((mode) => estimates[mode].high),
  );
  const padding = (max - min) * 0.08 || 0.01;
  const x = (n: number) =>
    (100 * (n - min + padding)) / (max - min + 2 * padding);
  return (
    <figure className="simulation-intervals">
      <figcaption>
        Estimated profit per round. Dots show the mean; lines show the
        approximate 95% interval. The dashed line marks zero (break-even). Exact
        values follow in the table.
      </figcaption>
      <div aria-hidden="true">
        {simulationModes.map((mode) => {
          const { mean, low, high } = estimates[mode];
          return (
            <div className="simulation-interval" key={mode}>
              <span>{simulationNames[mode]}</span>
              <svg viewBox="0 0 100 20" preserveAspectRatio="none">
                <line
                  className="interval-zero"
                  x1={x(0)}
                  x2={x(0)}
                  y1="0"
                  y2="20"
                />
                <line x1={x(low)} x2={x(high)} y1="10" y2="10" />
                <line x1={x(low)} x2={x(low)} y1="6" y2="14" />
                <line x1={x(high)} x2={x(high)} y1="6" y2="14" />
              </svg>
              <span className="interval-dot" style={{ left: `${x(mean)}%` }} />
            </div>
          );
        })}
      </div>
    </figure>
  );
}
