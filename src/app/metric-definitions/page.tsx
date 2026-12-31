import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { database } from "@/database/database";
import { isAverage } from "@/figures/figures";
import { loadDefinitions } from "@/figures/manage-metrics";
import { mayManage } from "@/people/permissions";
import { requirePerson } from "@/people/sign-in";
import { listVisibleProducts } from "@/products/products";
import { Header } from "../header";
import { addMetricAction } from "./actions";
import { MetricForm } from "./metric-form";

export const metadata: Metadata = { title: "Metric definitions" };

const empty = { product: "", apiName: "", name: "", counts: "", about: "Product", addsUp: "yes" };

export default async function MetricDefinitionsPage({
  searchParams,
}: PageProps<"/metric-definitions">) {
  const { name, roles } = await requirePerson(database());
  const metrics = await loadDefinitions(database(), roles);
  const isManager = mayManage(roles);
  const products = isManager ? await listVisibleProducts(database(), roles) : [];
  // The page of a product links to the form with that product chosen.
  const { product: chosen = "" } = await searchParams;
  const isKnown = chosen === "" || products.some(({ slug }) => slug === chosen);
  if (isManager && (typeof chosen !== "string" || !isKnown)) notFound();

  return (
    <>
      <Header signedIn={{ name, roles, current: "Metric definitions" }} />
      <main>
        <div className="title">
          <div>
            <h1>Metric definitions</h1>
            <p className="quiet">Every figure is a whole number, for one product in one period.</p>
          </div>
          {isManager && (
            <a className="button" href="#add">
              Add a metric
            </a>
          )}
        </div>
        <div className="table">
          <table>
            <thead>
              <tr>
                <th scope="col">Metric</th>
                <th scope="col">For</th>
                <th scope="col" className="explanation">
                  What it counts
                </th>
                <th scope="col">About</th>
                <th scope="col">Months add up</th>
                <th scope="col">Name in the API</th>
              </tr>
            </thead>
            <tbody>
              {metrics.map((metric) => {
                const { id, apiName, name, product, counts, about, addsUp, addedAt } = metric;
                const isSent = !isAverage(metric);
                return (
                  // Without the id: a key is in the page, and gaps would show that there are others.
                  <tr key={`${product?.slug ?? ""} ${apiName}`}>
                    <th scope="row">
                      {isManager && addedAt ? (
                        <Link href={`/metric-definitions/${String(id)}`}>{name}</Link>
                      ) : (
                        name
                      )}
                    </th>
                    <td className="short">{product?.name ?? "All products"}</td>
                    <td>{counts}</td>
                    <td className="short">{about}</td>
                    <td className="short">{isSent ? (addsUp ? "Yes" : "No") : "–"}</td>
                    <td className="short">{isSent ? <code>{apiName}</code> : "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p>
          When months don’t add up, the product has to send a figure for the quarter as well.
          Someone who is active in three months is still one user in the quarter.
        </p>
        {isManager && (
          <section className="panel" id="add">
            <h2>Add a metric</h2>
            <p>
              Products can send it at once. It starts as desired. When it is required, say so on the
              page of the <Link href="/products">product</Link>.
            </p>
            <MetricForm
              save={addMetricAction}
              start={{ ...empty, product: String(chosen) }}
              products={products.map(({ slug, name }) => ({
                slug,
                name,
              }))}
              button="Add metric"
            />
          </section>
        )}
      </main>
    </>
  );
}
