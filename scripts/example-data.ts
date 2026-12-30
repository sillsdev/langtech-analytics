import { database } from "@/database/database";
import { addPerson, giveRole } from "@/people/people";
import type { Role } from "@/people/permissions";
import { addProduct, listProducts } from "@/products/products";

// Made-up people must never end up between real ones.
const { hostname } = new URL(process.env.DATABASE_URL ?? "");
if (hostname !== "127.0.0.1" && hostname !== "localhost") {
  throw new Error("Example data is only for a database on your own computer.");
}

await addProduct(database(), { slug: "maple", name: "Maple" });
await addProduct(database(), { slug: "birch", name: "Birch" });
const maple = (await listProducts(database())).find(({ slug }) => slug === "maple");
if (!maple) throw new Error("Maple was not added.");

const people: { name: string; role?: Role }[] = [
  { name: "Adam", role: { role: "administrator" } },
  { name: "Petra", role: { role: "approver" } },
  { name: "Owen", role: { role: "owner", productId: maple.id } },
  { name: "Mia", role: { role: "member", productId: maple.id } },
  { name: "Sam" },
];
for (const { name, role } of people) {
  const email = `${name.toLowerCase()}@example.org`;
  const by = "command line";
  await addPerson(database(), { by, email, name: `${name}, ${role?.role ?? "no role"}` });
  if (role) await giveRole(database(), { by, email, role });
}
console.log("Added two products, and one person for each role.");
