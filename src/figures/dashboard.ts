import type { Pool } from "pg";
import { snapshot } from "@/database/database";
import type { Role } from "@/people/permissions";
import { monthOf, moveMonth, moveQuarter, quarterOf, type Period } from "@/periods/period";
import { listVisibleProducts } from "@/products/products";
import { approvalStates, type Status } from "./approval";
import { metricDetails, monthlyAverage, quarterMetrics } from "./figures";
import { monthFigure, quarterFigure } from "./quarter";
import { figuresBetween, metricSettings } from "./storage";

const maxQuarters = 8;
const maxMonths = 24;
const kinds = ["quarters", "months"] as const;

/** What someone with these roles asks to see, as it was typed in the address. */
interface Question {
  roles: Role[];
  product: string;
  metric?: string | string[] | undefined;
  /** Quarters or months. */
  per?: string | string[] | undefined;
  now: Date;
}

interface Shown {
  period: Period;
  /** Empty when there is no figure, which is not 0. */
  value: number | undefined;
  /** Only for a quarter, because nobody reviews a month. */
  status: Status | undefined;
}

/**
 * How one metric of a product develops. Undefined when something in the question doesn't exist or when
 * this person may not see it, so that nobody can tell the two apart.
 */
export async function loadDashboard(
  database: Pool,
  { roles, product: slug, metric: asked, per: askedPer = "quarters", now }: Question,
) {
  const products = await listVisibleProducts(database, roles);
  const product = products.find((found) => found.slug === slug);
  const askedMetric = quarterMetrics.find((metric) => metric === asked);
  if (!product || (asked !== undefined && !askedMetric)) return undefined;
  const per = kinds.find((kind) => kind === askedPer);
  if (!per) return undefined;
  if (per === "months" && askedMetric === monthlyAverage) return undefined;

  // One more than we show, for the period that still runs.
  const quarters = lastOnes(maxQuarters + 1, quarterOf(now), moveQuarter);
  const months = lastOnes(maxMonths + 1, monthOf(now), moveMonth);
  // At one moment, or a quarter could show a figure with the status of another one.
  const { sent, states, settings } = await snapshot(database, async (client) => {
    const from = moveQuarter(quarterOf(now), -maxQuarters);
    const until = moveQuarter(quarterOf(now), 1);
    const states = new Map<string, Status>();
    for (const quarter of per === "quarters" ? quarters : []) {
      const state = (await approvalStates(client, [product.id], quarter)).get(product.id);
      states.set(quarter.firstDay, state?.status ?? "nothing received");
    }
    return {
      sent: (await figuresBetween(client, [product.id], from, until)).get(product.id) ?? [],
      states,
      settings: (await metricSettings(client, [product.id])).get(product.id) ?? {},
    };
  });

  const all = quarterMetrics.map((metric) => ({
    metric,
    name: metricDetails[metric].name,
    quarters: shownOf(
      quarters.map((period) => ({
        period,
        value: quarterFigure(metric, period, sent).value,
        status: states.get(period.firstDay),
      })),
      maxQuarters,
    ),
    months:
      metric === monthlyAverage
        ? []
        : shownOf(
            months.map((period) => ({
              period,
              value: monthFigure(metric, period, sent),
              status: undefined,
            })),
            maxMonths,
          ),
  }));
  const chosen =
    all.find(({ metric }) => metric === askedMetric) ??
    all.find((metric) => metric[per].length > 0) ??
    all.find(({ quarters, months }) => quarters.length + months.length > 0) ??
    all[0];
  if (!chosen) return undefined;

  return {
    product,
    products,
    per,
    metric: chosen.metric,
    name: chosen.name,
    isNotApplicable:
      settings[chosen.metric === monthlyAverage ? "active_users" : chosen.metric] ===
      "not applicable",
    periods: chosen[per],
    metrics: all
      .filter(
        (found) =>
          found === chosen ||
          (found.quarters.length + found.months.length > 0 &&
            !(per === "months" && found.metric === monthlyAverage)),
      )
      .map(({ metric, name }) => ({ metric, name })),
  };
}

export type Dashboard = NonNullable<Awaited<ReturnType<typeof loadDashboard>>>;

/** So many periods up to and including this one, oldest first. */
const lastOnes = (
  count: number,
  last: Period,
  move: (period: Period, by: number) => Period,
): Period[] => Array.from({ length: count }, (_, index) => move(last, index + 1 - count));

/**
 * The newest of these periods, from the first one with a figure. The last one still runs, so it is only
 * there when it has a figure already.
 */
function shownOf(periods: Shown[], most: number): Shown[] {
  const known = hasValue(periods.at(-1)) ? periods : periods.slice(0, -1);
  const newest = known.slice(-most);
  const first = newest.findIndex(hasValue);
  return first === -1 ? [] : newest.slice(first);
}

const hasValue = (shown: Shown | undefined) => shown?.value !== undefined;
