import type { Pool } from "pg";
import { listOwners } from "@/people/people";
import { maySeeDrafts, type Role } from "@/people/permissions";
import {
  quarterOf,
  hasEnded,
  monthsOf,
  moveQuarter,
  parsePeriod,
  quarterName,
  type Period,
} from "@/periods/period";
import { listProducts } from "@/products/products";
import { metricDetails, metrics } from "./figures";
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
  const quarters = quartersSince(earliest([lastEnded(now), ...all.map(({ since }) => since)]), now);
  if (!quarters.includes(nameOf(period))) return undefined;
  const products = all.filter(({ since }) => since.firstDay <= period.firstDay);
  const ids = products.map(({ id }) => id);
  const sent = await figuresBetween(database, ids, period, moveQuarter(period, 1));
  const settings = await metricSettings(database, ids);
  const owners = await listOwners(database);

  return {
    period,
    ended: hasEnded(period, now),
    quarters,
    products: products.map((product) => {
      const own = sent.get(product.id) ?? [];
      const required = metrics.filter((metric) => !settings.get(product.id)?.[metric]);
      const isThere = (metric: (typeof metrics)[number]) =>
        quarterFigure(metric, period, own).value !== undefined;
      return {
        ...product,
        owners: owners.get(product.id) ?? [],
        required: required.length,
        found: required.filter(isThere).length,
        hasFigures: own.length > 0,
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
  const sent = (await figuresBetween(database, [product.id], from, until)).get(product.id) ?? [];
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
    quarters: quartersSince(product.since, now),
    quarterBefore: isShown(before) ? nameOf(before) : undefined,
    rows: rows.filter((row) => !isLeftOut(row)),
    missing: rows
      .filter(({ required, figure }) => required && figure.value === undefined)
      .map(({ name }) => name),
    notApplicable: rows.filter(isLeftOut).map(({ name }) => name),
    months: monthsWithFigures(period, sent),
    activeUsers: lastFive
      .filter(isShown)
      .flatMap(monthsOf)
      .map((month) => ({ month, value: monthValue("active_users", month, sent) })),
  };
}

const monthsWithFigures = (quarter: Period, sent: Sent[]) =>
  metrics
    .map((metric) => ({
      name: metricDetails[metric].name,
      values: monthsOf(quarter).map((month) => monthValue(metric, month, sent)),
    }))
    .filter(({ values }) => values.some((value) => value !== undefined));

/** The products whose figures someone may see before anyone approved them, and since which quarter. */
async function visibleProducts(database: Pool, roles: Role[], now: Date) {
  const products = (await listProducts(database)).filter(({ id }) => maySeeDrafts(roles, id));
  const days = await firstDays(
    database,
    products.map(({ id }) => id),
  );
  return products.map((product) => {
    const day = days.get(product.id);
    // Always the last quarter that ended too, or nobody would notice a product that sends nothing.
    const since = earliest([lastEnded(now), ...(day ? [quarterOf(new Date(day))] : [])]);
    return { ...product, since };
  });
}

const lastEnded = (now: Date) => moveQuarter(quarterOf(now), -1);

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
    names.push(nameOf(quarter));
    quarter = moveQuarter(quarter, -1);
  }
  return names;
}

const nameOf = ({ firstDay }: Period) => quarterName(firstDay);
