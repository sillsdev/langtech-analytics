import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { DatabaseError } from "pg";
import { database } from "@/database/database";
import { addPerson, giveRole } from "@/people/people";
import { listProducts } from "@/products/products";
import { addMadeUpProducts } from "./made-up-products";

const by = "command line";
const privateFile = "private/example-data.sql";
const { values: options } = parseArgs({ options: { replace: { type: "boolean" } } });

// Made-up people must never end up between real ones, and --replace must never empty a real database.
const { hostname, searchParams } = new URL(process.env.DATABASE_URL ?? "");
// A "host" after the question mark would replace the one before it.
if ((hostname !== "127.0.0.1" && hostname !== "localhost") || searchParams.has("host")) {
  throw new Error("Example data is only for a database on your own computer.");
}

const privateData = existsSync(privateFile) ? readFileSync(privateFile, "utf8") : undefined;

if (options.replace) {
  // Everything else belongs to a product or a person, so it goes too.
  await database().query("truncate products, people, log cascade");
} else if ((await listProducts(database())).length > 0) {
  throw new Error(
    "There are products already. To remove everything in this database first, run: pnpm example-data --replace",
  );
}

for (const name of [
  "Adam, administrator",
  "Petra, approver",
  "Owen, owner",
  "Mia, member",
  "Sam, no role",
]) {
  const email = `${name.split(",")[0]?.toLowerCase() ?? ""}@example.org`;
  await addPerson(database(), { by, email, name });
}

if (privateData === undefined) {
  await addMadeUpProducts();
  console.log(`Loaded the made-up products Maple and Birch, because there is no ${privateFile}.`);
} else {
  await runPrivateFile(privateData);
  // The file knows who works on which product. These roles are for all of them.
  await giveRole(database(), { by, email: "adam@example.org", role: { role: "administrator" } });
  await giveRole(database(), { by, email: "petra@example.org", role: { role: "approver" } });
  console.log(`Loaded your private figures from ${privateFile}. Don't share them.`);
}

async function runPrivateFile(sql: string) {
  try {
    // eslint-disable-next-line no-restricted-syntax -- The file is the query, on someone's own computer.
    await database().query(sql);
  } catch (error) {
    // The error of the database can quote the file, so none of it is shown or passed on.
    const { code, position } = error instanceof DatabaseError ? error : {};
    const line = position && sql.slice(0, Number(position)).split("\n").length;
    throw new Error(
      `${privateFile} has a mistake${line ? ` in line ${String(line)}` : ""} (Postgres error ${code ?? "unknown"}). Correct it, and run: pnpm example-data --replace`,
    );
  }
}
