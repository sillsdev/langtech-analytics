import type { Pool } from "pg";
import { snapshot } from "@/database/database";
import { listOwners } from "@/people/people";
import {
  mayApproveAsDepartment,
  mayApproveAsOwner,
  mayReopen,
  type Role,
} from "@/people/permissions";
import {
  hasEnded,
  lastEndedQuarter,
  moveQuarter,
  parsePeriod,
  quarterName,
  quarterOf,
  type Period,
} from "@/periods/period";
import { listVisibleProducts } from "@/products/products";
import { approvalStates, isLate, reviewUntil, type Status } from "./approval";
import { isAverage, settingIn, withAverage, type Metric } from "./figures";
import { quarterFigure, type Sent } from "./quarter";
import { figuresBetween, firstDays, listMetrics, metricSettings } from "./storage";

/** What someone with these roles asks to see, with the quarter as it was typed in the address. */
interface Question {
  roles: Role[];
  quarter: string;
  now: Date;
}

/** How far each product is in a quarter. Undefined for a quarter that we don't show. */
export async function loadOverview(database: Pool, { roles, quarter, now }: Question) {
  const period = readQuarter(quarter, now);
  if (!period) return undefined;

  const all = await visibleProducts(database, roles, now);
  const quarters = quartersSince(
    earliest([lastEndedQuarter(now), ...all.map(({ since }) => since)]),
    now,
  );
  if (!quarters.includes(quarterName(period))) return undefined;
  const products = all.filter(({ since }) => since.firstDay <= period.firstDay);
  const ids = products.map(({ id }) => id);
  const sent = await figuresBetween(database, ids, period, moveQuarter(period, 1));
  // Products stand next to each other here, so the metrics of one product don't count.
  const metrics = await listMetrics(database, []);
  const settings = await metricSettings(database, ids);
  const owners = await listOwners(database);
  const states = await approvalStates(database, ids, period);

  return {
    period,
    ended: hasEnded(period, now),
    reviewUntil: reviewUntil(period),
    quarters,
    products: products.map((product) => {
      const own = sent.get(product.id) ?? [];
      const status: Status = states.get(product.id)?.status ?? "nothing received";
      const required = metrics.filter(
        (metric) => settingIn(period, metric, settings.get(product.id) ?? {}) === "required",
      );
      const isThere = (metric: Metric) => quarterFigure(metric, period, own).value !== undefined;
      return {
        ...product,
        owners: owners.get(product.id) ?? [],
        required: required.length,
        found: required.filter(isThere).length,
        status,
        isLate: isLate(period, status, now),
      };
    }),
  };
}

/**
 * The figures of a product in a quarter, next to those of the quarter before. Undefined when there is
 * nothing to see or when this person may not see it, so that nobody can tell the two apart.
 */
export async function loadReview(
  database: Pool,
  { roles, quarter, now, product: slug }: Question & { product: string },
) {
  const product = (await visibleProducts(database, roles, now)).find(
    (found) => found.slug === slug,
  );
  const period = readQuarter(quarter, now);
  if (!product || !period) return undefined;
  const isShown = ({ firstDay }: Period) => firstDay >= product.since.firstDay;
  if (!isShown(period)) return undefined;

  const before = moveQuarter(period, -1);
  const from = moveQuarter(period, -4);
  const until = moveQuarter(period, 1);
  // At one moment, or someone could approve other figures than the ones that they see.
  const { state, sent, metrics, settings } = await snapshot(database, async (client) => ({
    state: (await approvalStates(client, [product.id], period)).get(product.id),
    sent: (await figuresBetween(client, [product.id], from, until)).get(product.id) ?? [],
    metrics: withAverage(await listMetrics(client, [product.id])),
    settings: (await metricSettings(client, [product.id])).get(product.id) ?? {},
  }));
  const status: Status = state?.status ?? "nothing received";

  const rows = metrics.map((metric) => {
    const set = settingIn(period, metric, settings);
    // Nobody waits for an average, so it is only ever "not applicable".
    const setting = isAverage(metric) && set !== "not applicable" ? undefined : set;
    return {
      metric: metric.apiName,
      name: metric.name,
      isOwn: metric.productId !== null,
      setting,
      required: setting === "required",
      before: quarterFigure(metric, before, sent).value,
      figure: quarterFigure(metric, period, sent),
    };
  });
  const isLeftOut = ({ setting, figure }: (typeof rows)[number]) =>
    setting === "not applicable" && figure.value === undefined;

  return {
    product,
    owners: (await listOwners(database)).get(product.id) ?? [],
    period,
    ended: hasEnded(period, now),
    reviewUntil: reviewUntil(period),
    isLate: isLate(period, status, now),
    approval: {
      status,
      newestId: state?.newestId,
      changes: state?.changes ?? [],
      finalSince: state?.finalSince,
      mayApproveAsOwner: mayApproveAsOwner(roles, product.id),
      mayApproveAsDepartment: mayApproveAsDepartment(roles),
      mayReopen: mayReopen(roles),
    },
    quarters: quartersSince(product.since, now),
    quarterBefore: isShown(before) ? quarterName(before) : undefined,
    rows: rows.filter((row) => !isLeftOut(row)),
    missing: rows
      .filter(({ required, figure }) => required && figure.value === undefined)
      .map(({ name }) => name),
    notApplicable: metrics
      .filter((metric) => !isAverage(metric))
      .filter(({ apiName }) => rows.some((row) => row.metric === apiName && isLeftOut(row)))
      .map(({ apiName, name }) => ({
        name,
        /** Whether figures for a part of the quarter were sent, although nobody expects them. */
        wasSent: sent.some(
          ({ period: { firstDay }, figures }) =>
            firstDay >= period.firstDay && figures[apiName] !== undefined,
        ),
      })),
    charts: chartsOf(
      metrics.filter((metric) => settingIn(period, metric, settings) !== "not applicable"),
      [-4, -3, -2, -1, 0].map((quarters) => moveQuarter(period, quarters)),
      sent,
    ),
  };
}

export type Review = NonNullable<Awaited<ReturnType<typeof loadReview>>>;

/**
 * The figures of these quarters, for each of these metrics that has any. All of them start with the
 * first quarter that has a figure for one of the metrics.
 */
function chartsOf(applicable: Metric[], quarters: Period[], sent: Sent[]) {
  const charts = applicable
    .map((metric) => ({
      metric: metric.apiName,
      name: metric.name,
      isOwn: metric.productId !== null,
      quarters: quarters.map((quarter) => ({
        quarter,
        value: quarterFigure(metric, quarter, sent).value,
      })),
    }))
    .filter(({ quarters }) => quarters.some(hasValue));
  const first = Math.min(...charts.map(({ quarters }) => quarters.findIndex(hasValue)));
  return charts.map((chart) => ({ ...chart, quarters: chart.quarters.slice(first) }));
}

const hasValue = ({ value }: { value?: number | undefined }) => value !== undefined;

/** The products whose figures someone may see, and since which quarter. */
async function visibleProducts(database: Pool, roles: Role[], now: Date) {
  const products = await listVisibleProducts(database, roles);
  const days = await firstDays(
    database,
    products.map(({ id }) => id),
  );
  return products.map((product) => {
    const day = days.get(product.id);
    // Always the last quarter that ended too, or nobody would notice a product that sends nothing.
    const since = earliest([lastEndedQuarter(now), ...(day ? [quarterOf(new Date(day))] : [])]);
    return { ...product, since };
  });
}

const earliest = (quarters: [Period, ...Period[]]) =>
  quarters.reduce((first, quarter) => (quarter.firstDay < first.firstDay ? quarter : first));

function readQuarter(text: string, now: Date): Period | undefined {
  const read = parsePeriod("quarter", text);
  if ("problem" in read) return undefined;
  return read.period.firstDay <= quarterOf(now).firstDay ? read.period : undefined;
}

/** The names of the quarters from the first up to the current one, newest first. */
function quartersSince(first: Period, now: Date): string[] {
  const names: string[] = [];
  for (let quarter = quarterOf(now); quarter.firstDay >= first.firstDay;) {
    names.push(quarterName(quarter));
    quarter = moveQuarter(quarter, -1);
  }
  return names;
}
