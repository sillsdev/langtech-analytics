import type { Pool } from "pg";
import { listOwners } from "@/people/people";
import {
  mayApproveAsDepartment,
  mayApproveAsOwner,
  maySeeFigures,
  type Role,
} from "@/people/permissions";
import {
  hasEnded,
  lastEndedQuarter,
  monthsOf,
  moveQuarter,
  parsePeriod,
  quarterName,
  quarterOf,
  type Period,
} from "@/periods/period";
import { listProducts } from "@/products/products";
import { approvalStates, isLate, reviewUntil, type ApprovalState, type Status } from "./approval";
import { metricDetails, metrics, type Metric } from "./figures";
import { monthValue, quarterFigure, type Sent } from "./quarter";
import { figuresBetween, firstDays, metricSettings } from "./storage";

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
  const settings = await metricSettings(database, ids);
  const owners = await listOwners(database);
  const states = await approvalStates(database, ids);

  return {
    period,
    ended: hasEnded(period, now),
    reviewUntil: reviewUntil(period),
    quarters,
    products: products.map((product) => {
      const own = sent.get(product.id) ?? [];
      const status: Status =
        states.get(product.id)?.get(period.firstDay)?.status ?? "nothing received";
      const required = metrics.filter((metric) => !settings.get(product.id)?.[metric]);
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
  const lastFive = [-4, -3, -2, -1, 0].map((quarters) => moveQuarter(period, quarters));
  const from = moveQuarter(period, -4);
  const until = moveQuarter(period, 1);
  // Before the figures, or someone could approve figures that arrived in between and that they didn't see.
  const state = (await approvalStates(database, [product.id]))
    .get(product.id)
    ?.get(period.firstDay);
  const sent = (await figuresBetween(database, [product.id], from, until)).get(product.id) ?? [];
  const status: Status = state?.status ?? "nothing received";
  const settings = (await metricSettings(database, [product.id])).get(product.id) ?? {};

  const rows = metrics.map((metric) => ({
    name: metricDetails[metric].name,
    setting: settings[metric],
    required: !settings[metric],
    before: quarterFigure(metric, before, sent).value,
    figure: quarterFigure(metric, period, sent),
  }));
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
      changes: await changesSinceApproval(database, product.id, period, state, sent),
      mayApproveAsOwner: mayApproveAsOwner(roles, product.id),
      mayApproveAsDepartment: mayApproveAsDepartment(roles),
    },
    quarters: quartersSince(product.since, now),
    quarterBefore: isShown(before) ? quarterName(before) : undefined,
    rows: rows.filter((row) => !isLeftOut(row)),
    missing: rows
      .filter(({ required, figure }) => required && figure.value === undefined)
      .map(({ name }) => name),
    notApplicable: rows.filter(isLeftOut).map(({ name }) => name),
    months: perMonth(monthsOf(period), sent),
    charts: perMonth(lastFive.filter(isShown).flatMap(monthsOf), sent),
  };
}

export type Review = NonNullable<Awaited<ReturnType<typeof loadReview>>>;

/** The figures of these months, for every metric that has any. */
const perMonth = (months: Period[], sent: Sent[]) =>
  metrics
    .map((metric) => ({
      metric,
      name: metricDetails[metric].name,
      months: months.map((month) => ({ month, value: monthValue(metric, month, sent) })),
    }))
    .filter(({ months }) => months.some(({ value }) => value !== undefined));

/** The figures of a corrected quarter that are no longer the ones that were approved. */
async function changesSinceApproval(
  database: Pool,
  id: number,
  period: Period,
  state: ApprovalState | undefined,
  now: Sent[],
) {
  if (state?.status !== "corrected") return [];
  const until = moveQuarter(period, 1);
  const approved =
    (await figuresBetween(database, [id], period, until, state.approvedId)).get(id) ?? [];
  return metrics
    .map((metric) => ({
      name: metricDetails[metric].name,
      before: quarterFigure(metric, period, approved).value,
      after: quarterFigure(metric, period, now).value,
    }))
    .filter(({ before, after }) => before !== after);
}

/** The products whose figures someone may see, and since which quarter. */
async function visibleProducts(database: Pool, roles: Role[], now: Date) {
  const products = (await listProducts(database)).filter(({ id }) => maySeeFigures(roles, id));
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
