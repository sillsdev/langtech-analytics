import { monthsOf, type Period } from "@/periods/period";

export const writeNumber = (value: number) => value.toLocaleString("en");

/** Writes how much a figure changed, with the figure it is compared with: +4% (461). */
export function writeChange(value: number | undefined, before: number | undefined): string {
  if (before === undefined) return "";
  const compared = `(${writeNumber(before)})`;
  if (value === before) return `No change ${compared}`;
  if (value === undefined || before === 0) return compared;
  const percentage = Math.round((value / before - 1) * 100);
  const sign = percentage > 0 ? "+" : percentage < 0 ? "−" : "";
  return `${sign}${writeNumber(Math.abs(percentage))}% ${compared}`;
}

/** Writes a day as people read it, such as 4 Jan 2027. */
export const writeDay = (day: string) =>
  new Date(day).toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "UTC" });

export const writeMonth = ({ firstDay }: Period, length: "long" | "short") =>
  new Date(firstDay).toLocaleString("en", { month: length, timeZone: "UTC" });

/** Writes the months of a quarter, such as October to December 2026. */
export function writeQuarter(quarter: Period): string {
  const [first, , last] = monthsOf(quarter) as [Period, Period, Period];
  return `${writeMonth(first, "long")} to ${writeMonth(last, "long")} ${last.firstDay.slice(0, 4)}`;
}
