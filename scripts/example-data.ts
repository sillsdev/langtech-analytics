import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { Client, DatabaseError } from "pg";
import { database } from "@/database/database";
import { addPerson, giveRole } from "@/people/people";
import { listProducts } from "@/products/products";
import { addMadeUpProducts } from "./made-up-products";

const by = "command line";
const privateFile = "private/example-data.sql";
const { values: options } = parseArgs({ options: { replace: { type: "boolean" } } });

// Made-up people must never end up between real ones, and --replace must never empty a real database.
// This asks the package that will connect, because another one can read another host in the same address.
const { host } = new Client({ connectionString: process.env.DATABASE_URL });
if (host !== "127.0.0.1" && host !== "localhost") {
  throw new Error("Example data is only for a database on your own computer.");
}

const privateData = existsSync(privateFile) ? readFileSync(privateFile, "utf8") : undefined;

if (options.replace) {
  // Everything else belongs to a product or a person, so it goes too.
  await database().query("truncate products, people, log cascade");
  // The ones that were there from the start stay, because a migration made them.
  await database().query("delete from metrics where added_at is not null");
} else if ((await listProducts(database())).length > 0) {
  throw new Error(
    "There are products already. To remove everything in this database first, run: pnpm example-data --replace",
  );
}

const people = {
  adam: "Adam, administrator",
  petra: "Petra, approver",
  owen: "Owen, owner",
  mia: "Mia, member",
  sam: "Sam, no role",
};
for (const [address, name] of Object.entries(people)) {
  await addPerson(database(), { by, email: `${address}@example.org`, name });
}

if (privateData === undefined) {
  await addMadeUpProducts();
  console.log(`Loaded the made-up products Maple and Birch, because there is no ${privateFile}.`);
} else {
  await runPrivateFile(privateData);
  // The file only gives roles for a product, and these are for all products. They come after it,
  // because a file that gives them too would fail on a role that is already there.
  await giveRole(database(), { by, email: "adam@example.org", role: { role: "administrator" } });
  await giveRole(database(), { by, email: "petra@example.org", role: { role: "approver" } });
  console.log(`Loaded your private figures from ${privateFile}. Don't share them.`);
}

async function runPrivateFile(sql: string) {
  const client = await database().connect();
  // Postgres would write a query with a mistake, so the whole file, in its log.
  await client.query("set log_min_messages = panic");
  try {
    // eslint-disable-next-line no-restricted-syntax -- The file is the query, on someone's own computer.
    await client.query(sql);
  } catch (error) {
    // The error of the database can quote the file, so none of it is shown or passed on.
    const { code, position } = error instanceof DatabaseError ? error : {};
    const line = position && sql.slice(0, Number(position)).split("\n").length;
    throw new Error(
      `${privateFile} has a mistake${line ? ` in line ${String(line)}` : ""} (Postgres error ${code ?? "unknown"}). Correct it, and run: pnpm example-data --replace`,
    );
  } finally {
    client.release(true);
  }
}
