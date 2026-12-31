import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Header } from "@/app/header";
import { database } from "@/database/database";
import { topics } from "@/figures/figures";
import { loadMetric } from "@/figures/manage-metrics";
import { requirePerson } from "@/people/sign-in";
import { changeMetricAction } from "../actions";
import { MetricForm } from "../metric-form";

// Without the name of the metric, because this is also the title for people who may not see it.
export const metadata: Metadata = { title: "Metric" };

export default async function MetricPage({ params }: PageProps<"/metric-definitions/[id]">) {
  const { name, roles } = await requirePerson(database());
  const id = Number((await params).id);
  const metric = await loadMetric(database(), roles, id);
  if (!metric) notFound();

  return (
    <>
      <Header signedIn={{ name, roles, current: "Metric definitions" }} />
      <main>
        <div>
          <nav aria-label="Breadcrumb" className="breadcrumb">
            <Link href="/metric-definitions">Metric definitions</Link>
            <span>{metric.name}</span>
          </nav>
          <h1>{metric.name}</h1>
          <p className="quiet">
            {metric.product ? `Only for ${metric.product.name}` : "For all products"}
          </p>
        </div>
        <section className="panel">
          <h2>Change this metric</h2>
          <MetricForm
            save={changeMetricAction}
            start={{ ...metric, product: "", addsUp: metric.addsUp ? "yes" : "no" }}
            isFixed={metric.hasFigures}
            topics={topics}
            button="Save"
          >
            <input type="hidden" name="id" value={metric.id} />
          </MetricForm>
        </section>
      </main>
    </>
  );
}
