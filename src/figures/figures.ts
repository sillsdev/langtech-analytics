export const metrics = [
  "active_users",
  "active_projects",
  "new_projects",
  "user_countries",
  "languages",
  "downloads",
  "installs",
  "releases",
  "support_tickets",
  "community_topics",
] as const;

export type Metric = (typeof metrics)[number];

/** Worked out from the three months, so a product can't send it. */
export const monthlyAverage = "average_monthly_active_users";

export type QuarterMetric = Metric | typeof monthlyAverage;

/** What a quarter has a figure for, in the order in which people see it. */
export const quarterMetrics = metrics.flatMap((metric): QuarterMetric[] =>
  metric === "active_users" ? [metric, monthlyAverage] : [metric],
);

/** The metric that a product sends for this one, which is another one only for the average. */
export const sentMetric = (metric: QuarterMetric): Metric =>
  metric === monthlyAverage ? "active_users" : metric;

interface Details {
  name: string;
  /** What the metric tells us about. */
  about: "Product" | "Projects" | "Users";
  /** Whether the figures of shorter periods add up to a longer one. */
  addsUp: boolean;
}

/** How people read a metric. What it counts is in `openapi.json`, for the products that send it. */
export const metricDetails: Record<QuarterMetric, Details> = {
  // Someone who is active in three months is still one user in the quarter.
  active_users: { name: "Active users", about: "Users", addsUp: false },
  [monthlyAverage]: { name: "Average monthly active users", about: "Users", addsUp: false },
  active_projects: { name: "Active projects", about: "Projects", addsUp: false },
  new_projects: { name: "New projects", about: "Projects", addsUp: true },
  user_countries: { name: "User countries", about: "Users", addsUp: false },
  languages: { name: "Languages", about: "Projects", addsUp: false },
  downloads: { name: "Downloads", about: "Product", addsUp: true },
  installs: { name: "Installs", about: "Users", addsUp: true },
  releases: { name: "Releases", about: "Product", addsUp: true },
  support_tickets: { name: "Support tickets", about: "Product", addsUp: true },
  community_topics: { name: "Community topics", about: "Product", addsUp: true },
};

/** The figures of one product in one period. A metric that isn't here is missing, which is not 0. */
export type Figures = Partial<Record<Metric, number>>;

/** Desired: we would like it, but the product may not be able to measure it yet. */
export const settings = ["required", "desired", "not applicable"] as const;

export type Setting = (typeof settings)[number];

/** The metrics that a product doesn't have to send, and why. */
export type Settings = Partial<Record<Metric, Exclude<Setting, "required">>>;

export const isSetting = (text: string): text is Setting =>
  settings.some((setting) => setting === text);

export const isMetric = (name: string): name is Metric => metrics.some((metric) => metric === name);

/** Reads the body of a request, such as `{ "metrics": { "active_users": 42 } }`. */
export function parseFigures(body: unknown): { figures: Figures } | { problem: string } {
  if (!isObject(body) || !isObject(body.metrics) || Object.keys(body).length > 1) {
    return { problem: 'Send only an object with metrics: { "metrics": { "active_users": 42 } }.' };
  }
  const figures: Figures = {};
  for (const [name, value] of Object.entries(body.metrics)) {
    if (!isMetric(name)) {
      return { problem: `Unknown metric: ${name}. Use one of: ${metrics.join(", ")}.` };
    }
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
      return { problem: `The value of ${name} must be a whole number of 0 or more.` };
    }
    figures[name] = value;
  }
  if (Object.keys(figures).length === 0) return { problem: "Send at least one metric." };
  return { figures };
}

export function sameFigures(some: Figures, others: Figures): boolean {
  return metrics.every((metric) => some[metric] === others[metric]);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
