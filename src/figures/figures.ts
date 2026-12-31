import { hasEnded, type Period } from "@/periods/period";

export const topics = ["Product", "Projects", "Users"] as const;

export type Topic = (typeof topics)[number];

/** Something that products count. */
export interface Metric {
  id: number;
  /** The only product that can send it, or null when all products can. */
  productId: number | null;
  /** The name that products send, such as active_users. */
  apiName: string;
  /** The name that people read. */
  name: string;
  /** What it counts. */
  counts: string;
  /** What the metric tells us about. */
  about: Topic;
  /** Whether the figures of shorter periods add up to a longer one. */
  addsUp: boolean;
  /** Null for the metrics that were there from the start. */
  addedAt: Date | null;
}

/** A metric as pages about one product use it. */
export interface ShownMetric {
  /** Its name in the API. */
  metric: string;
  name: string;
  /** Whether only this product has it. */
  isOwn: boolean;
}

export const shownAs = ({ apiName, name, productId }: Metric): ShownMetric => ({
  metric: apiName,
  name,
  isOwn: productId !== null,
});

/** Worked out from the three months, so a product can't send it. */
export const monthlyAverage = "average_monthly_active_users";

export const isAverage = ({ apiName }: { apiName: string }) => apiName === monthlyAverage;

const averageOf = (activeUsers: Metric): Metric => ({
  ...activeUsers,
  apiName: monthlyAverage,
  name: "Average monthly active users",
  counts:
    "The average of active users in the three months of a quarter, rounded to a whole number. We work it out, so products don’t send it.",
});

/** What a quarter has a figure for: these metrics, with the average after active users. */
export const withAverage = (metrics: Metric[]) =>
  metrics.flatMap((metric) =>
    metric.apiName === "active_users" ? [metric, averageOf(metric)] : [metric],
  );

/** The name that a product sends for this metric, which is another one only for the average. */
export const sentName = (apiName: string) =>
  apiName === monthlyAverage ? "active_users" : apiName;

/**
 * The figures of one product in one period, by the name in the API. A metric that isn't here is
 * missing, which is not 0.
 */
export type Figures = Partial<Record<string, number>>;

/** Desired: we would like it, but the product may not be able to measure it yet. */
export const settings = ["required", "desired", "not applicable"] as const;

export type Setting = (typeof settings)[number];

/** What someone chose for the metrics of a product, by the name in the API. */
export type Settings = Partial<Record<string, Setting>>;

export const isSetting = (text: string): text is Setting =>
  settings.some((setting) => setting === text);

/** The setting of a metric for a product. A metric that was added later starts as desired. */
export const settingOf = ({ apiName, addedAt }: Metric, chosen: Settings): Setting =>
  chosen[sentName(apiName)] ?? (addedAt ? "desired" : "required");

/**
 * The same for one quarter. Nobody knew of a metric in a quarter that ended before it was added, so it is
 * not required there.
 */
export function settingIn(quarter: Period, metric: Metric, chosen: Settings): Setting {
  const setting = settingOf(metric, chosen);
  const isNewer = metric.addedAt !== null && hasEnded(quarter, metric.addedAt);
  return setting === "required" && isNewer ? "desired" : setting;
}

/**
 * Reads the body of a request, such as `{ "metrics": { "active_users": 42 } }`. Whether the product has
 * these metrics is up to `unknownMetric`.
 */
export function parseFigures(body: unknown): { figures: Figures } | { problem: string } {
  if (!isObject(body) || !isObject(body.metrics) || Object.keys(body).length > 1) {
    return { problem: 'Send only an object with metrics: { "metrics": { "active_users": 42 } }.' };
  }
  const sent = Object.entries(body.metrics);
  if (sent.length === 0) return { problem: "Send at least one metric." };
  const figures: [string, number][] = [];
  for (const [name, value] of sent) {
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
      return { problem: `The value of ${name} must be a whole number of 0 or more.` };
    }
    figures.push([name, value]);
  }
  // Unlike figures[name] = value, this keeps a name such as __proto__, so that it is refused.
  return { figures: Object.fromEntries(figures) };
}

/** Says which of these figures is for none of the metrics, if any. */
export function unknownMetric(figures: Figures, metrics: Metric[]): string | undefined {
  const names = metrics.map(({ apiName }) => apiName);
  const unknown = Object.keys(figures).find((name) => !names.includes(name));
  return unknown === undefined
    ? undefined
    : `Unknown metric: ${unknown}. Use one of: ${names.join(", ")}.`;
}

export const sameFigures = (some: Figures, others: Figures) =>
  Object.keys({ ...some, ...others }).every((name) => some[name] === others[name]);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
