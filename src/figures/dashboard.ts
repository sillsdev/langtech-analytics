import type { Pool } from "pg";
import { snapshot } from "@/database/database";
import type { Role } from "@/people/permissions";
import { monthsOf, moveQuarter, quarterOf, type Period } from "@/periods/period";
import { listVisibleProducts } from "@/products/products";
import { approvalStates, type Status } from "./approval";
import { isAverage, monthlyAverage, settingOf, withAverage, type Metric } from "./figures";
import { monthFigure, quarterFigure } from "./quarter";
import { figuresBetween, listMetrics, metricSettings } from "./storage";

const maxQuarters = 8;
const maxMonths = maxQuarters * 3;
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
  if (!product) return undefined;
  const metrics = withAverage(await listMetrics(database, [product.id]));
  if (asked !== undefined && !metrics.some(({ apiName }) => apiName === asked)) return undefined;
  const per = kinds.find((kind) => kind === askedPer);
  if (!per) return undefined;
  if (per === "months" && asked === monthlyAverage) return undefined;

  // One quarter more than we show, because the last one still runs.
  const quarters = Array.from({ length: maxQuarters + 1 }, (_, index) =>
    moveQuarter(quarterOf(now), index - maxQuarters),
  );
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

  const isPerQuarter = per === "quarters";
  const months = quarters.flatMap(monthsOf).filter(({ firstDay }) => new Date(firstDay) <= now);
  const firstDayOf = (day: string) =>
    isPerQuarter ? quarterOf(new Date(day)).firstDay : `${day.slice(0, 7)}-01`;
  // Only what was sent for a period itself, because searching two years for every figure is slow.
  const periods = (isPerQuarter ? quarters : months).map((period) => ({
    period,
    own: sent.filter((some) => firstDayOf(some.period.firstDay) === period.firstDay),
  }));
  const available = metrics
    .filter((metric) => isPerQuarter || !isAverage(metric))
    .map((metric) => ({
      metric,
      periods: shownOf(
        periods.map(({ period, own }) => ({
          period,
          value: isPerQuarter
            ? quarterFigure(metric, period, own).value
            : monthFigure(metric, period, own),
          status: states.get(period.firstDay),
        })),
        isPerQuarter ? maxQuarters : maxMonths,
      ),
    }));
  const chosen =
    available.find(({ metric }) => metric.apiName === asked) ??
    available.find(({ periods }) => periods.length > 0) ??
    available[0];
  if (!chosen) return undefined;

  return {
    product,
    products,
    per,
    ...shownAs(chosen.metric),
    isNotApplicable: settingOf(chosen.metric, settings) === "not applicable",
    periods: chosen.periods,
    metrics: available
      .filter((found) => found === chosen || found.periods.length > 0)
      .map(({ metric }) => shownAs(metric)),
  };
}

const shownAs = ({ apiName, name, productId }: Metric) => ({
  metric: apiName,
  name,
  /** Whether only this product has it. */
  isOwn: productId !== null,
});

export type Dashboard = NonNullable<Awaited<ReturnType<typeof loadDashboard>>>;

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
