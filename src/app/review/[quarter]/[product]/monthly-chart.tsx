import { writeMonth, writeNumber } from "@/app/format";
import type { Period } from "@/periods/period";

interface Month {
  month: Period;
  value: number | undefined;
}

const width = 900;
const height = 190;
const top = 24;
const bottom = 40;

/** Active users per month. The last three months are the quarter that is open. */
export function MonthlyChart({ months }: { months: Month[] }) {
  const highest = Math.max(1, ...months.map(({ value }) => value ?? 0));
  const step = width / months.length;
  const baseline = height - bottom;

  return (
    <section className="panel">
      <h2>Active users per month</h2>
      <Average months={months.slice(-3)} />
      <div className="chart">
        <svg
          viewBox={`0 0 ${String(width)} ${String(height)}`}
          role="img"
          aria-label={inWords(months)}
        >
          <line x1={0} x2={width} y1={baseline} y2={baseline} />
          {months.map(({ month, value }, index) => {
            const middle = (index + 0.5) * step;
            const size = ((value ?? 0) / highest) * (baseline - top);
            const isOpen = index >= months.length - 3;
            return (
              <g key={month.firstDay} className={isOpen ? "open" : undefined}>
                {value !== undefined && (
                  <>
                    <title>{`${monthAndYear(month)}: ${writeNumber(value)}`}</title>
                    <rect
                      className="target"
                      x={index * step}
                      y={0}
                      width={step}
                      height={baseline}
                    />
                    <rect x={middle - 12} y={baseline - size} width={24} height={size} rx={3} />
                    {isOpen && (
                      <text x={middle} y={baseline - size - 7}>
                        {writeNumber(value)}
                      </text>
                    )}
                  </>
                )}
                <text className="axis" x={middle} y={baseline + 17}>
                  {writeMonth(month, "short")}
                </text>
                {(index === 0 || month.firstDay.slice(5, 7) === "01") && (
                  <text className="axis" x={middle} y={baseline + 33}>
                    {month.firstDay.slice(0, 4)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}

function Average({ months }: { months: Month[] }) {
  const values = months.flatMap(({ value }) => value ?? []);
  if (values.length < months.length) return null;
  const average = Math.round(values.reduce((total, value) => total + value, 0) / values.length);
  return (
    <p>
      <strong>{writeNumber(average)}</strong> on average per month in this quarter
    </p>
  );
}

const inWords = (months: Month[]) =>
  `Active users per month: ${months
    .flatMap(({ month, value }) =>
      value === undefined ? [] : `${monthAndYear(month)} ${writeNumber(value)}`,
    )
    .join(", ")}`;

const monthAndYear = (month: Period) =>
  `${writeMonth(month, "long")} ${month.firstDay.slice(0, 4)}`;
