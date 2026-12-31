import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { writeChange, writeDay, writeNumber, writeQuarter } from "@/app/format";
import { Header } from "@/app/header";
import { Menu } from "@/app/menu";
import { Status } from "@/app/status";
import { database } from "@/database/database";
import { sentMetric } from "@/figures/figures";
import { loadReview, type Review } from "@/figures/review";
import { requirePerson } from "@/people/sign-in";
import { quarterName } from "@/periods/period";
import { Notice } from "../../notice";
import { Approval } from "./approval";
import { Chart } from "./chart";

// Without the name of the product, because this is also the title for people who may not see it.
export const metadata: Metadata = { title: "Figures of a quarter" };

export default async function ReviewPage({
  params,
  searchParams,
}: PageProps<"/review/[quarter]/[product]">) {
  const { name, roles } = await requirePerson(database());
  const review = await loadReview(database(), { ...(await params), roles, now: new Date() });
  if (!review) notFound();
  const { product, owners, period, quarters, notApplicable, charts } = review;
  const quarter = quarterName(period);
  const { chart: asked, again } = await searchParams;
  const chosen = charts.find(({ metric }) => metric === asked);
  const chart = chosen ?? charts[0];
  // An average has no months of its own, so this leads to the months that it comes from.
  const ofMonths = chart && sentMetric(chart.metric);
  const addressOf = (quarter: string, metric = chosen?.metric) =>
    `/review/${quarter}/${product.slug}${metric ? `?chart=${metric}` : ""}`;

  return (
    <>
      <Header signedIn={{ name, current: "Review" }} />
      <main>
        <nav aria-label="Breadcrumb" className="breadcrumb">
          <Link href={`/review/${quarter}`}>← Review</Link>
          <span>{product.name}</span>
          <span>{quarter}</span>
        </nav>
        <div className="title">
          <div>
            <p className="eyebrow">
              {quarter} · {writeQuarter(period)}
            </p>
            <h1>
              {product.name} <Status status={review.approval.status} isLate={review.isLate} />
            </h1>
            <p className="quiet">Owner: {owners.join(", ") || "nobody yet"}</p>
          </div>
          <div className="menus">
            <Link
              className="button"
              href={`/dashboard/${product.slug}?${ofMonths ? `metric=${ofMonths}&` : ""}per=months`}
            >
              See month by month <span className="badge preview">Preview</span>
            </Link>
            <Menu
              label="Quarter"
              chosen={quarter}
              options={quarters.map((name) => ({
                name,
                address: addressOf(name),
              }))}
            />
          </div>
        </div>
        <Completeness review={review} />
        <Approval review={review} again={again} />
        <Figures review={review} />
        {notApplicable.length > 0 && (
          <p className="quiet">
            Not applicable to this product:{" "}
            {notApplicable
              .map(({ name, wasSent }) =>
                wasSent ? `${name} (but months or days were sent)` : name,
              )
              .join(", ")}
          </p>
        )}
        {chart && (
          <Chart
            chart={chart}
            options={charts.map(({ name, metric }) => ({
              name,
              address: addressOf(quarter, metric),
            }))}
          />
        )}
      </main>
    </>
  );
}

function Completeness({ review: { ended, missing } }: { review: Review }) {
  if (!ended) {
    return (
      <Notice kind="info" title="This quarter has not ended yet">
        More figures can come in.
      </Notice>
    );
  }
  if (missing.length === 0) return <Notice kind="good" title="All required figures are there" />;
  return (
    <Notice
      kind="warning"
      title={
        missing.length === 1
          ? "1 required figure is missing"
          : `${String(missing.length)} required figures are missing`
      }
    >
      {missing.join(", ")}
    </Notice>
  );
}

function Figures({ review: { period, quarterBefore, rows } }: { review: Review }) {
  return (
    <div className="table">
      <table>
        <thead>
          <tr>
            <th scope="col">Metric</th>
            <th scope="col" className="number chosen">
              {quarterName(period)}
            </th>
            {quarterBefore && (
              <th scope="col" className="number">
                Change from {quarterBefore}
              </th>
            )}
            <th scope="col">Source</th>
            <th scope="col">Received</th>
            <th scope="col" className="explanation">
              Explanation
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ metric, name, before, figure, required, setting }) => (
            <tr key={metric}>
              <th scope="row">
                {name}{" "}
                {setting === "not applicable" && (
                  <span className="badge unexpected">Not applicable</span>
                )}
              </th>
              <td className="number chosen">
                {figure.value !== undefined && <strong>{writeNumber(figure.value)}</strong>}
                {figure.value === undefined && required && <span className="missing">Missing</span>}
                {figure.value === undefined && setting === "desired" && "Not available yet"}
              </td>
              {quarterBefore && (
                <td className="number quiet">{writeChange(figure.value, before)}</td>
              )}
              <td className="short">{figure.source}</td>
              <td className="short quiet">{figure.receivedOn && writeDay(figure.receivedOn)}</td>
              <td className="quiet">
                {figure.explanation}
                {setting === "not applicable" && ", but marked as not applicable to this product"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
