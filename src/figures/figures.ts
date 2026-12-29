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

type Metric = (typeof metrics)[number];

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
