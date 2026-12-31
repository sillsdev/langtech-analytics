/** What a figure is counted over. All periods follow the calendar in UTC. */
export interface Period {
  kind: PeriodKind;
  /** The first day, written as `2026-10-01`. */
  firstDay: string;
}

const kinds = ["day", "week", "month", "quarter"] as const;
type PeriodKind = (typeof kinds)[number];

const isKind = (text: string): text is PeriodKind => kinds.some((kind) => kind === text);

type Result = { period: Period } | { problem: string };

/** Reads a period as an address writes it, such as `month` and `2026-10`. */
export function parsePeriod(kind: string, text: string): Result {
  if (!isKind(kind)) {
    return { problem: `Use one of these kinds of period: ${kinds.join(", ")}.` };
  }
  switch (kind) {
    case "day":
      return isDay(text) ? found(kind, text) : { problem: "Write a day as 2026-10-15." };
    case "week":
      return parseWeek(text);
    case "month":
      return isDay(`${text}-01`)
        ? found(kind, `${text}-01`)
        : { problem: "Write a month as 2026-10." };
    case "quarter":
      return parseQuarter(text);
  }
}

/** Writes a period as an address does, such as `month/2026-10`. */
export function periodAddress(period: Period): string {
  const { kind, firstDay } = period;
  switch (kind) {
    case "day":
    case "week":
      return `${kind}/${firstDay}`;
    case "month":
      return `month/${firstDay.slice(0, 7)}`;
    case "quarter":
      return `quarter/${quarterName(period)}`;
  }
}

/** Whether the last day of the period is over. */
export function hasEnded(period: Period, now: Date): boolean {
  return now >= startOfNext(period);
}

/** The quarter that this moment falls in. */
export function quarterOf(date: Date): Period {
  const firstMonth = Math.floor(date.getUTCMonth() / 3) * 3;
  return {
    kind: "quarter",
    firstDay: dayOf(new Date(Date.UTC(date.getUTCFullYear(), firstMonth))),
  };
}

/** The quarter that many quarters later, or earlier when the number is negative. */
export const moveQuarter = (quarter: Period, quarters: number): Period => ({
  kind: "quarter",
  firstDay: monthsLater(quarter.firstDay, quarters * 3),
});

/** The month that this moment falls in. */
export const monthOf = (date: Date): Period => ({
  kind: "month",
  firstDay: `${dayOf(date).slice(0, 7)}-01`,
});

/** The month that many months later, or earlier when the number is negative. */
export const moveMonth = (month: Period, months: number): Period => ({
  kind: "month",
  firstDay: monthsLater(month.firstDay, months),
});

/** The last quarter that ended, which is the one to review. */
export const lastEndedQuarter = (now: Date) => moveQuarter(quarterOf(now), -1);

export const monthsOf = (quarter: Period): Period[] =>
  [0, 1, 2].map((months) => ({ kind: "month", firstDay: monthsLater(quarter.firstDay, months) }));

export function daysOf(month: Period): Period[] {
  const end = startOfNext(month);
  const days: Period[] = [];
  for (const day = startOf(month.firstDay); day < end; day.setUTCDate(day.getUTCDate() + 1)) {
    days.push({ kind: "day", firstDay: dayOf(day) });
  }
  return days;
}

/** The day that many days later. */
export function dayAfter(day: string, days: number): string {
  const date = startOf(day);
  date.setUTCDate(date.getUTCDate() + days);
  return dayOf(date);
}

const found = (kind: PeriodKind, firstDay: string): Result => ({ period: { kind, firstDay } });

function parseWeek(text: string): Result {
  if (!isDay(text)) return { problem: "Write a week as the Monday it starts on: 2026-10-12." };
  const monday = mondayOf(text);
  return monday === text
    ? found("week", text)
    : { problem: `A week starts on a Monday. ${text} is in the week of ${monday}.` };
}

// The fiscal year is named after the year it ends in, and starts in October of the year before.
const monthsFromOctoberToJanuary = 3;

function parseQuarter(text: string): Result {
  const match = /^FY(\d\d)Q([1-4])$/.exec(text);
  if (!match) return { problem: "Write a fiscal quarter as FY27Q1, for October to December 2026." };
  const [, year, quarter] = match.map(Number) as [number, number, number];
  const firstMonth = (quarter - 1) * 3 - monthsFromOctoberToJanuary;
  return found("quarter", dayOf(new Date(Date.UTC(2000 + year, firstMonth))));
}

/** The name of a quarter, such as FY27Q1. */
export function quarterName(quarter: Period): string {
  const date = startOf(quarter.firstDay);
  date.setUTCMonth(date.getUTCMonth() + monthsFromOctoberToJanuary);
  const year = String(date.getUTCFullYear()).slice(2);
  return `FY${year}Q${String(date.getUTCMonth() / 3 + 1)}`;
}

/** The name of a month, such as October. */
export const monthName = ({ firstDay }: Period) =>
  startOf(firstDay).toLocaleString("en", { month: "long", timeZone: "UTC" });

function startOfNext({ kind, firstDay }: Period): Date {
  const date = startOf(firstDay);
  switch (kind) {
    case "day":
      date.setUTCDate(date.getUTCDate() + 1);
      break;
    case "week":
      date.setUTCDate(date.getUTCDate() + 7);
      break;
    case "month":
      date.setUTCMonth(date.getUTCMonth() + 1);
      break;
    case "quarter":
      date.setUTCMonth(date.getUTCMonth() + 3);
      break;
  }
  return date;
}

function mondayOf(day: string): string {
  const daysSinceMonday = (startOf(day).getUTCDay() + 6) % 7;
  return dayAfter(day, -daysSinceMonday);
}

function monthsLater(firstDay: string, months: number): string {
  const date = startOf(firstDay);
  date.setUTCMonth(date.getUTCMonth() + months);
  return dayOf(date);
}

const startOf = (day: string) => new Date(`${day}T00:00:00Z`);
const dayOf = (date: Date) => date.toISOString().slice(0, 10);

/** Whether this is a day that exists. JavaScript would read 30 February as 2 March. */
function isDay(text: string): boolean {
  if (!/^20\d\d-\d\d-\d\d$/.test(text)) return false;
  const date = startOf(text);
  return !Number.isNaN(date.getTime()) && dayOf(date) === text;
}
