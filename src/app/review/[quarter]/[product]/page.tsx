import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { writeChange, writeDay, writeNumber, writeQuarter } from "@/app/format";
import { Header } from "@/app/header";
import { database } from "@/database/database";
import { loadReview } from "@/figures/review";
import { requirePerson } from "@/people/sign-in";
import { monthName, monthsOf, quarterName } from "@/periods/period";
import { Menu } from "../../menu";
import { Notice } from "../../notice";
import { Status } from "../../status";
import { Approval } from "./approval";
import { MonthlyChart } from "./monthly-chart";

// Without the name of the product, because this is also the title for people who may not see it.
export const metadata: Metadata = { title: "Figures of a quarter" };

type Review = NonNullable<Awaited<ReturnType<typeof loadReview>>>;

export default async function ReviewPage({
  params,
  searchParams,
}: PageProps<"/review/[quarter]/[product]">) {
  const { name, roles } = await requirePerson(database());
  const review = await loadReview(database(), { ...(await params), roles, now: new Date() });
  if (!review) notFound();
  const { product, owners, period, quarters, notApplicable, months, charts } = review;
  const quarter = quarterName(period);
  const asked = (await searchParams).chart;
  const chosen = charts.find(({ metric }) => metric === asked);
  const chart = chosen ?? charts[0];
  const addressOf = (quarter: string, metric = chosen?.metric) =>
    `/review/${quarter}/${product.slug}${metric ? `?chart=${metric}` : ""}`;

  return (
    <>
      <Header name={name} />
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
          <Menu
            label="Quarter"
            chosen={quarter}
            options={quarters.map((name) => ({
              name,
              address: addressOf(name),
            }))}
          />
        </div>
        <Completeness review={review} />
        <Approval review={review} again={"again" in (await searchParams)} />
        <Figures review={review} />
        {notApplicable.length > 0 && (
          <p className="quiet">Not applicable to this product: {notApplicable.join(", ")}</p>
        )}
        {chart && (
          <MonthlyChart
            name={chart.name}
            months={chart.months}
            options={charts.map(({ name, metric }) => ({
              name,
              address: addressOf(quarter, metric),
            }))}
          />
        )}
        {months.length > 0 && <Months review={review} />}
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
          {rows.map(({ name, before, figure, required }) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td className="number chosen">
                {figure.value !== undefined && <strong>{writeNumber(figure.value)}</strong>}
                {figure.value === undefined && required && <span className="missing">Missing</span>}
                {figure.value === undefined && !required && "Not available yet"}
              </td>
              {quarterBefore && (
                <td className="number quiet">{writeChange(figure.value, before)}</td>
              )}
              <td className="short">{figure.source}</td>
              <td className="short quiet">{figure.receivedOn && writeDay(figure.receivedOn)}</td>
              <td className="quiet">{figure.explanation}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Months({ review: { period, months } }: { review: Review }) {
  return (
    <section>
      <h2>Per month</h2>
      <div className="table">
        <table>
          <thead>
            <tr>
              <th scope="col">Metric</th>
              {monthsOf(period).map((month) => (
                <th scope="col" className="number" key={month.firstDay}>
                  {monthName(month, "long")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {months.map(({ name, months }) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                {months.map(({ month, value }) => (
                  <td className="number" key={month.firstDay}>
                    {writeOrDash(value)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const writeOrDash = (value: number | undefined) => (value === undefined ? "–" : writeNumber(value));
