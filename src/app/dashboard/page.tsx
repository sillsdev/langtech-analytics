import { redirect } from "next/navigation";
import { database } from "@/database/database";
import { requirePerson } from "@/people/sign-in";
import { listVisibleProducts } from "@/products/products";

/** Opens the first product that this person may see. Without any, the start page says so. */
export default async function DashboardPage() {
  const { roles } = await requirePerson(database());
  const [first] = await listVisibleProducts(database(), roles);
  redirect(first ? `/dashboard/${first.slug}` : "/");
}
