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

/** How people read a metric, and whether the figures of shorter periods add up to a longer one. */
export const metricDetails: Record<Metric, { name: string; addsUp: boolean }> = {
  // Someone who is active in three months is still one user in the quarter.
  active_users: { name: "Active users", addsUp: false },
  active_projects: { name: "Active projects", addsUp: false },
  new_projects: { name: "New projects", addsUp: true },
  user_countries: { name: "User countries", addsUp: false },
  languages: { name: "Languages", addsUp: false },
  downloads: { name: "Downloads", addsUp: true },
  installs: { name: "Installs", addsUp: true },
  releases: { name: "Releases", addsUp: true },
  support_tickets: { name: "Support tickets", addsUp: true },
  community_topics: { name: "Community topics", addsUp: true },
};

/** The figures of one product in one period. A metric that isn't here is missing, which is not 0. */
export type Figures = Partial<Record<Metric, number>>;

const isMetric = (name: string): name is Metric => metrics.some((metric) => metric === name);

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
