import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Header } from "@/app/header";
import { Notice } from "@/app/notice";
import { database } from "@/database/database";
import { settings } from "@/figures/figures";
import { mayManage } from "@/people/permissions";
import { requirePerson } from "@/people/sign-in";
import { loadProduct } from "@/products/manage";
import { changeSettingsAction, renameProductAction } from "../actions";
import { Tokens } from "./tokens";

// Without the name of the product, because this is also the title for people who may not see it.
export const metadata: Metadata = { title: "Product" };

type Loaded = NonNullable<Awaited<ReturnType<typeof loadProduct>>>;

export default async function ProductPage({
  params,
  searchParams,
}: PageProps<"/products/[product]">) {
  const { name, roles } = await requirePerson(database());
  const { product: slug } = await params;
  const found = await loadProduct(database(), { roles, product: slug, now: new Date() });
  if (!found) notFound();
  const { product, tokens } = found;
  const { again } = await searchParams;

  return (
    <>
      <Header signedIn={{ name, roles, current: "Products" }} />
      <main>
        <div>
          <nav aria-label="Breadcrumb" className="breadcrumb">
            <Link href="/products">Products</Link>
            <span>{product.name}</span>
          </nav>
          <h1>{product.name}</h1>
          <p className="quiet">
            Name for web addresses: <code>{product.slug}</code>
          </p>
        </div>
        {again === "settings" && (
          <Notice kind="warning" title="The settings were not saved">
            Someone else changed them after you opened the page. These are the settings now.
          </Notice>
        )}
        <Settings found={found} mayAdd={mayManage(roles)} />
        {tokens && (
          <>
            <Tokens product={product.slug} tokens={tokens} />
            <section className="panel">
              <h2>Name</h2>
              {again === "name-taken" && (
                <p className="missing">Another product has this name. Choose another one.</p>
              )}
              {again === "name" && (
                <p className="missing">Write a name of 1 to 100 characters, on one line.</p>
              )}
              <form action={renameProductAction} className="stack">
                <input type="hidden" name="product" value={product.slug} />
                <label className="field">
                  The name that people read
                  <input
                    key={product.name}
                    name="name"
                    required
                    maxLength={100}
                    defaultValue={product.name}
                  />
                </label>
                <button>Change name</button>
              </form>
            </section>
          </>
        )}
      </main>
    </>
  );
}

const settingWords = {
  required: "Required",
  desired: "Desired",
  "not applicable": "Not applicable",
};

interface SettingsProps {
  found: Loaded;
  /** Whether this person may add a metric. */
  mayAdd: boolean;
}

const Settings = ({ found: { product, settings: chosen }, mayAdd }: SettingsProps) => (
  <section className="panel">
    <h2>Metrics</h2>
    <p>
      A required figure counts as missing when it doesn’t arrive. A change here never changes a
      figure or ends an approval.
    </p>
    <form action={changeSettingsAction} className="stack">
      <input type="hidden" name="product" value={product.slug} />
      <table className="settings">
        <tbody>
          {chosen.map(({ metric, name, isOwn, setting, isSentAnyway }) => (
            // The key shows what is stored now, also when someone else changed it.
            <tr key={`${metric} ${setting}`}>
              <th scope="row">
                <label htmlFor={metric}>{name}</label>{" "}
                {isOwn && <span className="quiet">only this product</span>}
              </th>
              <td>
                <input type="hidden" name="metric" value={metric} />
                <input type="hidden" name={`${metric} before`} value={setting} />
                <select id={metric} name={`${metric} after`} defaultValue={setting}>
                  {settings.map((option) => (
                    <option key={option} value={option}>
                      {settingWords[option]}
                    </option>
                  ))}
                </select>
                {isSentAnyway && <p className="missing">This product does send this metric</p>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button className="primary">Save</button>
    </form>
    {mayAdd && (
      <p>
        Is a metric not in this list?{" "}
        <Link href={`/metric-definitions?product=${product.slug}#add`}>Add a metric</Link>, only for{" "}
        {product.name} or for all products.
      </p>
    )}
  </section>
);
