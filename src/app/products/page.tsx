import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { writeDay } from "@/app/format";
import { Header } from "@/app/header";
import { database } from "@/database/database";
import { requirePerson } from "@/people/sign-in";
import { loadProducts } from "@/products/manage";
import { addProductAction } from "./actions";

export const metadata: Metadata = { title: "Products" };

type Products = NonNullable<Awaited<ReturnType<typeof loadProducts>>>["products"];

const problems = new Map([
  ["name-taken", "Another product has this name. Choose another one."],
  ["address-taken", "Another product has this name for web addresses. Choose another one."],
  ["address", "Use only small letters and digits, with a hyphen between words."],
  ["name", "Write a name of 1 to 100 characters, on one line."],
]);

export default async function ProductsPage({ searchParams }: PageProps<"/products">) {
  const { name, roles } = await requirePerson(database());
  const found = await loadProducts(database(), roles);
  if (!found) notFound();
  const { again } = await searchParams;
  const problem = typeof again === "string" ? problems.get(again) : undefined;

  return (
    <>
      <Header signedIn={{ name, roles, current: "Products" }} />
      <main>
        <div>
          <h1>Products</h1>
          <p className="quiet">
            {found.mayManage
              ? "Add products, manage their tokens and choose which metrics they send"
              : "Choose which metrics each product has to send"}
          </p>
        </div>
        {found.products.length === 0 ? (
          <p>There are no products yet.</p>
        ) : (
          <List products={found.products} />
        )}
        {found.mayManage && (
          <section className="panel">
            <h2>Add a product</h2>
            {problem && <p className="missing">The product was not added. {problem}</p>}
            <form action={addProductAction} className="stack">
              <label className="field">
                Name
                <input name="name" required maxLength={100} />
              </label>
              <label className="field">
                Name for web addresses
                <input
                  name="slug"
                  required
                  maxLength={50}
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  title="Small letters and digits, with a hyphen between words"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-describedby="slug-hint"
                />
              </label>
              <p id="slug-hint" className="quiet">
                Small letters and digits, with a hyphen between words, such as red-maple. This can’t
                change later, because teams use it in their code.
              </p>
              <button className="primary">Add product</button>
            </form>
          </section>
        )}
      </main>
    </>
  );
}

const List = ({ products }: { products: Products }) => (
  <div className="table">
    <table>
      <thead>
        <tr>
          <th scope="col">Product</th>
          <th scope="col">Owner</th>
          <th scope="col">Figures last arrived</th>
        </tr>
      </thead>
      <tbody>
        {products.map(({ slug, name, owners, lastArrival }) => (
          <tr key={slug}>
            <th scope="row">
              <Link href={`/products/${slug}`}>{name}</Link>
            </th>
            <td className="quiet">{owners.join(", ") || "No owner yet"}</td>
            <td className="short">{lastArrival ? writeDay(lastArrival) : "Never"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
