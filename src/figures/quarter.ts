import { daysOf, monthsOf, periodAddress, type Period } from "@/periods/period";
import { metricDetails, type Figures, type Metric } from "./figures";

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
 * The figure of a quarter: the one that was sent for it, or else the sum of its months. A month that
 * was not sent is the sum of its days. We only add up when nothing is missing, and never weeks, because
 * a week can fall in two months.
 */
export function quarterFigure(metric: Metric, quarter: Period, all: Sent[]): QuarterFigure {
  const figures = figuresOf(metric, all);
  const own = figures([quarter])[0];
  if (own) return { ...own, explanation: "Sent for the quarter" };

  const months = monthsOf(quarter).map((month) => ({
    name: monthName(month),
    sent: figures([month]),
    days: figures(daysOf(month)),
    dayCount: daysOf(month).length,
  }));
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

  const missing = months.filter(
    ({ sent, days, dayCount }) => sent.length === 0 && days.length < dayCount,
  );
  if (missing.length > 0) return { explanation: whatIsMissing(missing) };

  const parts = months.map(({ sent, days }) => (sent.length > 0 ? sent : days));
  const totals = parts.map((part) => sum(part.map(({ value }) => value)));
  return {
    value: sum(totals),
    source: [...new Set(parts.flat().map(({ source }) => source))].join(", "),
    receivedOn: newest(parts.flat()),
    explanation: `Added up: ${totals.join(" + ")}`,
  };
}

/** The figure of a month: the one that was sent for it, or else the sum of all its days. */
export function monthValue(metric: Metric, month: Period, all: Sent[]): number | undefined {
  const figures = figuresOf(metric, all);
  const own = figures([month])[0];
  if (own) return own.value;
  const days = figures(daysOf(month));
  const isComplete = metricDetails[metric].addsUp && days.length === daysOf(month).length;
  return isComplete ? sum(days.map(({ value }) => value)) : undefined;
}

/** Finds the figures for one metric in the periods asked for, and skips what was not sent. */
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
    sentences.unshift(`${without.join(" and ")} ${without.length === 1 ? "was" : "were"} not sent`);
  }
  return sentences.join(". ");
}

const monthName = ({ firstDay }: Period) =>
  new Date(firstDay).toLocaleString("en", { month: "long", timeZone: "UTC" });

/** Days are written as 2027-01-04, so that the last one in the alphabet is also the newest. */
const newest = (figures: { receivedOn: string }[]) =>
  figures
    .map(({ receivedOn }) => receivedOn)
    .toSorted()
    .at(-1) ?? "";

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
