import { writeNumber } from "@/app/format";
import type { Review } from "@/figures/review";
import { quarterName } from "@/periods/period";
import { Menu } from "../../menu";

const width = 900;
const height = 175;
const top = 24;
const bottom = 25;
const barWidth = 56;

interface Props {
  /** The metric to show. */
  chart: Review["charts"][number];
  /** The metrics that have a chart, each with its address. */
  options: { name: string; address: string }[];
}

/** A metric per quarter. The last one is the quarter that is open. */
export function Chart({ chart: { name, quarters }, options }: Props) {
  const highest = Math.max(1, ...quarters.map(({ value }) => value ?? 0));
  const step = width / quarters.length;
  const baseline = height - bottom;

  return (
    <section className="panel">
      <div className="title">
        <h2>{name} per quarter</h2>
        {options.length > 1 && <Menu label="Chart" chosen={name} options={options} />}
      </div>
      <div className="chart">
        <svg
          viewBox={`0 0 ${String(width)} ${String(height)}`}
          role="img"
          aria-label={`${name} per quarter: ${quarters.map(inWords).join(", ")}`}
        >
          <line x1={0} x2={width} y1={baseline} y2={baseline} />
          {quarters.map(({ quarter, value }, index) => {
            const middle = (index + 0.5) * step;
            const size = ((value ?? 0) / highest) * (baseline - top);
            return (
              <g
                key={quarter.firstDay}
                className={index === quarters.length - 1 ? "open" : undefined}
              >
                {value !== undefined && (
                  <>
                    <rect
                      x={middle - barWidth / 2}
                      y={baseline - size}
                      width={barWidth}
                      height={size}
                      rx={3}
                    />
                    <text x={middle} y={baseline - size - 7}>
                      {writeNumber(value)}
                    </text>
                  </>
                )}
                <text className="axis" x={middle} y={baseline + 18}>
                  {quarterName(quarter)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}

const inWords = ({ quarter, value }: Props["chart"]["quarters"][number]) =>
  `${quarterName(quarter)} ${value === undefined ? "no figure" : writeNumber(value)}`;
