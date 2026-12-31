import { daysOf, monthName, monthsOf, periodAddress, type Period } from "@/periods/period";
import {
  metricDetails,
  monthlyAverage,
  quarterMetrics,
  type Figures,
  type Metric,
  type QuarterMetric,
} from "./figures";

/** What counts now for one period. */
export interface Sent {
  period: Period;
  /** Where the figures come from, such as the API. */
  source: string;
  /** The day on which they arrived, in UTC. */
  receivedOn: string;
  figures: Figures;
}

interface QuarterFigure {
  /** Empty when the figure is missing. */
  value?: number;
  source?: string;
  receivedOn?: string;
  /** How we got the figure, or why it is missing. */
  explanation: string;
}

/**
 * The figures of a quarter that differ: another value, a new figure, or one that is gone. This decides
 * whether an approval still counts, so the way in which we got a figure doesn't matter.
 */
export const changedFigures = (quarter: Period, before: Sent[], after: Sent[]) =>
  quarterMetrics
    .map((metric) => ({
      name: metricDetails[metric].name,
      before: quarterFigure(metric, quarter, before).value,
      after: quarterFigure(metric, quarter, after).value,
    }))
    .filter(({ before, after }) => before !== after);

/**
 * The figure of a quarter: the one that was sent for it, or else the sum of its months. A month that
 * was not sent is the sum of its days. We only add up when nothing is missing, and never weeks, because
 * a week can fall in two months.
 */
export function quarterFigure(metric: QuarterMetric, quarter: Period, all: Sent[]): QuarterFigure {
  if (metric === monthlyAverage) return averageOfMonths(quarter, all);
  const figures = figuresOf(metric, all);
  const own = figures([quarter])[0];
  if (own) return { ...own, explanation: "Sent for the quarter" };

  const months = monthsOf(quarter).map((month) => readMonth(figures, month));
  if (months.every(({ sent, days }) => sent.length + days.length === 0)) {
    return { explanation: "Not sent for the quarter, its months or its days" };
  }

  if (!metricDetails[metric].addsUp) {
    const sent = months.flatMap(({ name, sent }) =>
      sent.map(({ value }) => `${name} ${String(value)}`),
    );
    return {
      explanation:
        sent.length > 0
          ? `Only months were sent, and they can’t be added up: ${sent.join(", ")}`
          : "Only days were sent, and they can’t be added up",
    };
  }

  const missing = months.filter(({ parts }) => parts.length === 0);
  if (missing.length > 0) return { explanation: whatIsMissing(missing) };

  const parts = months.flatMap(({ parts }) => parts);
  const totals = months.map(({ parts }) => sum(parts));
  return {
    value: sum(parts),
    ...originOf(parts),
    explanation: `Added up: ${totals.join(" + ")}`,
  };
}

/** The figure of a month: the one that was sent for it, or else the sum of its days when all are there. */
export function monthFigure(metric: Metric, month: Period, all: Sent[]): number | undefined {
  const { sent, parts } = readMonth(figuresOf(metric, all), month);
  const counted = metricDetails[metric].addsUp ? parts : sent;
  return counted.length > 0 ? sum(counted) : undefined;
}

/** The average of the monthly active users, only when all three months were sent. */
function averageOfMonths(quarter: Period, all: Sent[]): QuarterFigure {
  const figures = figuresOf("active_users", all);
  const months = monthsOf(quarter);
  const sent = figures(months);
  if (sent.length === 0) return { explanation: "No months were sent" };

  const missing = months.filter((month) => figures([month]).length === 0);
  if (missing.length > 0) {
    return { explanation: notSent(missing.map(monthName)) };
  }
  return {
    value: Math.round(sum(sent) / sent.length),
    ...originOf(sent),
    explanation: `Average of the months: ${sent.map(({ value }) => value).join(", ")}`,
  };
}

/** What was sent for a month and for its days. */
function readMonth(figures: ReturnType<typeof figuresOf>, month: Period) {
  const sent = figures([month]);
  const days = figures(daysOf(month));
  const dayCount = daysOf(month).length;
  const allDays = days.length === dayCount ? days : [];
  return {
    name: monthName(month),
    sent,
    days,
    dayCount,
    /** The figures that add up to the month. Empty when it is not complete. */
    parts: sent.length > 0 ? sent : allDays,
  };
}

/**
 * Finds the figures for one metric in the periods asked for, and skips what was not sent. When a period
 * is there twice, the last one counts.
 */
function figuresOf(metric: Metric, all: Sent[]) {
  const found = new Map(all.map((sent) => [periodAddress(sent.period), sent]));
  return (periods: Period[]) =>
    periods.flatMap((period) => {
      const sent = found.get(periodAddress(period));
      const value = sent?.figures[metric];
      return sent && value !== undefined
        ? [{ value, source: sent.source, receivedOn: sent.receivedOn }]
        : [];
    });
}

function whatIsMissing(months: { name: string; days: unknown[]; dayCount: number }[]): string {
  const without = months.filter(({ days }) => days.length === 0).map(({ name }) => name);
  const incomplete = months.filter(({ days }) => days.length > 0);
  const sentences = incomplete.map(({ name, days, dayCount }) => {
    const count = dayCount - days.length;
    return `${name} is not complete: ${count === 1 ? "1 day was" : `${String(count)} days were`} not sent`;
  });
  if (without.length > 0) {
    sentences.unshift(notSent(without));
  }
  return sentences.join(". ");
}

const notSent = (months: string[]) =>
  `${months.join(" and ")} ${months.length === 1 ? "was" : "were"} not sent`;

/** Every source of these figures, and the day on which the newest arrived. */
const originOf = (figures: { source: string; receivedOn: string }[]) => ({
  source: [...new Set(figures.map(({ source }) => source))].join(", "),
  // Days are written as 2027-01-04, so that the last one in the alphabet is also the newest.
  receivedOn:
    figures
      .map(({ receivedOn }) => receivedOn)
      .toSorted()
      .at(-1) ?? "",
});

const sum = (figures: { value: number }[]) =>
  figures.reduce((total, { value }) => total + value, 0);
