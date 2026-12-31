import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Header } from "@/app/header";
import { database } from "@/database/database";
import { requirePerson } from "@/people/sign-in";
import { listVisibleProducts } from "@/products/products";

export const metadata: Metadata = { title: "Dashboard" };

/** Opens the first product that this person may see. */
export default async function DashboardPage() {
  const { name, roles } = await requirePerson(database());
  const [first] = await listVisibleProducts(database(), roles);
  if (first) redirect(`/dashboard/${first.slug}`);

  return (
    <>
      <Header signedIn={{ name, current: "Dashboard" }} />
      <main>
        <h1>Dashboard</h1>
        <p>There are no products yet.</p>
      </main>
    </>
  );
}
