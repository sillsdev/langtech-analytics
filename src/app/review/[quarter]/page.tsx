import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { writeDay, writeQuarter } from "@/app/format";
import { Header } from "@/app/header";
import { Menu } from "@/app/menu";
import { Notice } from "@/app/notice";
import { Status } from "@/app/status";
import { database } from "@/database/database";
import { loadOverview } from "@/figures/review";
import { requirePerson } from "@/people/sign-in";
import { quarterName } from "@/periods/period";

export const metadata: Metadata = { title: "Review" };

type Overview = NonNullable<Awaited<ReturnType<typeof loadOverview>>>;

export default async function OverviewPage({ params }: PageProps<"/review/[quarter]">) {
  const { name, roles } = await requirePerson(database());
  const overview = await loadOverview(database(), { ...(await params), roles, now: new Date() });
  if (!overview) notFound();
  const { period, ended, reviewUntil, quarters, products } = overview;
  const quarter = quarterName(period);

  return (
    <>
      <Header signedIn={{ name, roles, current: "Review" }} />
      <main>
        <div className="title">
          <div>
            <p className="eyebrow">
              {quarter} · {writeQuarter(period)}
            </p>
            <h1>Review</h1>
            <p className="quiet">Owners review these figures until {writeDay(reviewUntil)}</p>
          </div>
          <Menu
            label="Quarter"
            chosen={quarter}
            options={quarters.map((name) => ({ name, address: `/review/${name}` }))}
          />
        </div>
        {!ended && (
          <Notice kind="info" title="This quarter has not ended yet">
            More figures can come in.
          </Notice>
        )}
        {products.length === 0 ? (
          <p>There are no products yet.</p>
        ) : (
          <Products quarter={quarter} products={products} />
        )}
      </main>
    </>
  );
}

function Products({ quarter, products }: { quarter: string; products: Overview["products"] }) {
  return (
    <div className="table">
      <table>
        <thead>
          <tr>
            <th scope="col">Product</th>
            <th scope="col">Owner</th>
            <th scope="col" className="number">
              Required figures
            </th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {products.map(({ slug, name, owners, required, found, status, isLate }) => (
            <tr key={slug}>
              <th scope="row">
                <Link href={`/review/${quarter}/${slug}`}>{name}</Link>
              </th>
              <td className="quiet">{owners.join(", ") || "No owner yet"}</td>
              <td className="number">
                {found} of {required}
              </td>
              <td>
                <Status status={status} isLate={isLate} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
