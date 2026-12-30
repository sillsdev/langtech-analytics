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

interface Details {
  name: string;
  /** What it counts, in the same words as in `openapi.json`. */
  definition: string;
  /** What the metric tells something about. */
  about: "Product" | "Projects" | "Users";
  /**
   * Whether the figures of shorter periods add up to a longer one. Someone who is active in three months
   * is still one user in the quarter.
   */
  addsUp: boolean;
}

export const metricDetails: Record<Metric, Details> = {
  active_users: {
    name: "Active users",
    definition:
      "People who used the product at least once. Signed-in users where possible, otherwise an approximation, such as the number of devices.",
    about: "Users",
    addsUp: false,
  },
  active_projects: {
    name: "Active projects",
    definition:
      "Projects with at least one meaningful event. A product without projects counts languages.",
    about: "Projects",
    addsUp: false,
  },
  new_projects: {
    name: "New projects",
    definition: "Projects created.",
    about: "Projects",
    addsUp: true,
  },
  user_countries: {
    name: "User countries",
    definition: "Different countries where users are.",
    about: "Users",
    addsUp: false,
  },
  languages: {
    name: "Languages",
    definition: "Different project languages worked on, not the language of the screens.",
    about: "Projects",
    addsUp: false,
  },
  downloads: {
    name: "Downloads",
    definition: "Downloads of the product.",
    about: "Product",
    addsUp: true,
  },
  installs: {
    name: "Installs",
    definition: "First runs on a device.",
    about: "Users",
    addsUp: true,
  },
  releases: {
    name: "Releases",
    definition: "Releases of any type: stable, beta and alpha.",
    about: "Product",
    addsUp: true,
  },
  support_tickets: {
    name: "Support tickets",
    definition: "New support requests, without internal development issues.",
    about: "Product",
    addsUp: true,
  },
  community_topics: {
    name: "Community topics",
    definition: "New support topics started by the community.",
    about: "Product",
    addsUp: true,
  },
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
