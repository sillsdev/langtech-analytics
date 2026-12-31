import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Bars, type Bar } from "@/app/bars";
import { writeMonth, writeNumber } from "@/app/format";
import { Header } from "@/app/header";
import { Menu } from "@/app/menu";
import { Status, statusWords } from "@/app/status";
import { database } from "@/database/database";
import { loadDashboard, type Dashboard } from "@/figures/dashboard";
import { monthlyAverage } from "@/figures/figures";
import { requirePerson } from "@/people/sign-in";
import { monthName, quarterName } from "@/periods/period";

// Without the name of the product, because this is also the title for people who may not see it.
export const metadata: Metadata = { title: "Dashboard" };

const perNames = { quarters: "Quarters", months: "Months" };

export default async function ProductDashboardPage({
  params,
  searchParams,
}: PageProps<"/dashboard/[product]">) {
  const { name: person, roles } = await requirePerson(database());
  const { metric: asked, per: askedPer } = await searchParams;
  const { product: slug } = await params;
  const dashboard = await loadDashboard(database(), {
    roles,
    product: slug,
    metric: asked,
    per: askedPer,
    now: new Date(),
  });
  if (!dashboard) notFound();
  const { product, products, per, metric, name, metrics, periods, isNotApplicable } = dashboard;
  const title = `${name} per ${per === "quarters" ? "quarter" : "month"}`;
  const addressOf = (change: { product?: string; metric?: string; per?: string }) => {
    const to = { product: product.slug, metric, per, ...change };
    return `/dashboard/${to.product}?metric=${to.metric}&per=${to.per}`;
  };

  return (
    <>
      <Header signedIn={{ name: person, current: "Dashboard" }} />
      <main>
        <div className="title">
          <h1>{product.name}</h1>
          <Menu
            label="Product"
            chosen={product.name}
            options={products.map(({ slug, name }) => ({
              name,
              address: addressOf({ product: slug }),
            }))}
          />
        </div>
        <section className="panel">
          <div className="title">
            <h2>{title}</h2>
            <div className="menus">
              <Menu
                label="Metric"
                chosen={name}
                options={metrics.map(({ metric, name }) => ({
                  name,
                  address: addressOf({ metric }),
                }))}
              />
              {metric !== monthlyAverage && (
                <Menu
                  label="Period"
                  chosen={perNames[per]}
                  options={Object.entries(perNames).map(([per, name]) => ({
                    name,
                    address: addressOf({ per }),
                  }))}
                />
              )}
            </div>
          </div>
          {periods.length > 0 && (per === "months" || isNotApplicable) && (
            <p className="badges">
              {per === "months" && <span className="badge unexpected">Not reviewed</span>}
              {isNotApplicable && <span className="badge unexpected">Not applicable</span>}
            </p>
          )}
          {periods.length === 0 ? (
            <p>There are no {per} with a figure for this metric.</p>
          ) : (
            <Bars label={`${title}. The table has the same figures.`} bars={periods.map(barOf)} />
          )}
        </section>
        {periods.length > 0 && <Figures name={name} periods={periods} />}
      </main>
    </>
  );
}

type Shown = Dashboard["periods"][number];

function barOf({ period, value, status }: Shown, index: number): Bar {
  if (status) {
    const words = value === undefined ? [] : statusWords[status].split(" ");
    return {
      name: quarterName(period),
      axis: [quarterName(period), ...words],
      value,
      look:
        status === "department approved"
          ? "strong"
          : status === "owner approved"
            ? undefined
            : "draft",
    };
  }
  const month = monthName(period);
  const isNewYear = index === 0 || month === "January";
  return {
    name: writeMonth(period),
    axis: [month.slice(0, 3), ...(isNewYear ? [period.firstDay.slice(0, 4)] : [])],
    value,
  };
}

/** The newest first, because a small screen starts with that. */
function Figures({ name, periods }: { name: string; periods: Shown[] }) {
  const hasStatus = periods.some(({ status }) => status);
  return (
    <div className="table">
      <table>
        <thead>
          <tr>
            <th scope="col">{hasStatus ? "Quarter" : "Month"}</th>
            <th scope="col" className="number">
              {name}
            </th>
            {hasStatus && <th scope="col">Status</th>}
          </tr>
        </thead>
        <tbody>
          {periods.toReversed().map(({ period, value, status }) => (
            <tr key={period.firstDay}>
              <th scope="row">{status ? quarterName(period) : writeMonth(period)}</th>
              <td className="number">
                {value === undefined ? "No figure" : <strong>{writeNumber(value)}</strong>}
              </td>
              {status && (
                <td>
                  <Status status={status} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
