import { writeNumber } from "./format";

const width = 900;
const height = 175;
const top = 24;
const line = 18;
/** With more bars than this, their numbers would touch each other. */
const mostNumbers = 12;

export interface Bar {
  /** The full name of the period, which nobody else has. */
  name: string;
  /** What stands under the bar, line by line. */
  axis: string[];
  /** Empty when there is no figure, which is not 0. */
  value: number | undefined;
  /** How the bar looks. It never says something that the text doesn't say too. */
  look?: "strong" | "draft" | undefined;
}

/** A bar for each period. The numbers must also be somewhere as text, because not every bar has one. */
export function Bars({ label, bars }: { label: string; bars: Bar[] }) {
  const highest = Math.max(1, ...bars.map(({ value }) => value ?? 0));
  const step = width / bars.length;
  const barWidth = Math.min(56, step * 0.7);
  const baseline = height - 25;
  const lines = Math.max(...bars.map(({ axis }) => axis.length));

  return (
    // It scrolls on a small screen, and without a tab stop that needs a mouse in some browsers.
    <div
      className={bars.length * lines > 5 ? "chart many" : "chart"}
      role="region"
      aria-label="Chart"
      tabIndex={0}
    >
      <svg
        viewBox={`0 0 ${String(width)} ${String(height + (lines - 1) * line)}`}
        role="img"
        aria-label={label}
      >
        <line x1={0} x2={width} y1={baseline} y2={baseline} />
        {bars.map(({ name, axis, value, look }, index) => {
          const middle = (index + 0.5) * step;
          const size = ((value ?? 0) / highest) * (baseline - top);
          return (
            <g key={name} className={look}>
              <title>{`${name}: ${value === undefined ? "no figure" : writeNumber(value)}`}</title>
              {/* Easier to point at than a low bar. */}
              <rect className="target" x={index * step} width={step} height={baseline} />
              {value !== undefined && (
                <rect
                  x={middle - barWidth / 2}
                  y={baseline - size}
                  width={barWidth}
                  height={size}
                  rx={3}
                />
              )}
              {hasNumber(bars, index) && (
                <text x={middle} y={baseline - size - 7}>
                  {value === undefined ? "–" : writeNumber(value)}
                </text>
              )}
              {axis.map((text, number) => (
                <text key={text} className="axis" x={middle} y={baseline + (number + 1) * line}>
                  {text}
                </text>
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Always the last figure and the highest one, unless those two are too close to each other. */
function hasNumber(bars: Bar[], index: number): boolean {
  const last = bars.findLastIndex(({ value }) => value !== undefined);
  if (bars.length <= mostNumbers || bars[index]?.value === undefined || index === last) return true;
  const values = bars.map(({ value }) => value ?? 0);
  return index === values.lastIndexOf(Math.max(...values)) && index < last - 1;
}
