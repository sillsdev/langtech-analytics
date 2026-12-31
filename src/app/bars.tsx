import { writeNumber } from "./format";

const width = 900;
const height = 175;
/** Room beside the first and the last bar, because a large number is wider than a narrow bar. */
const margin = 24;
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
  /** The names of its styles. They never say something that the text doesn't say too. */
  look?: string | undefined;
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
        viewBox={[-margin, 0, width + 2 * margin, height + (lines - 1) * line].join(" ")}
        role="img"
        aria-label={label}
      >
        <line x1={-margin} x2={width + margin} y1={baseline} y2={baseline} />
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

/**
 * With many bars only the last figure and the highest one, unless those two are too close to each other.
 * And always a gap and a 0, because neither has a bar to see.
 */
function hasNumber(bars: Bar[], index: number): boolean {
  const last = bars.findLastIndex(({ value }) => value !== undefined);
  if (bars.length <= mostNumbers || !bars[index]?.value || index === last) return true;
  const values = bars.map(({ value }) => value ?? 0);
  return index === values.lastIndexOf(Math.max(...values)) && index < last - 1;
}
