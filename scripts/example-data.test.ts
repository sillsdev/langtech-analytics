import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { testDatabase } from "@/database/testing";
import { listMetrics } from "@/figures/storage";
import { listPeople, rolesOf } from "@/people/people";
import { addProduct, listProducts } from "@/products/products";

// Each run starts Node.js again, and a computer that is busy needs a while for that.
vi.setConfig({ testTimeout: 60_000 });

const database = await testDatabase();
const address = database.options.connectionString ?? "";
let folder: string;

beforeEach(async () => {
  await database.query("truncate products, people, log cascade");
  await database.query("delete from metrics where added_at is not null");
  folder = await mkdtemp(join(tmpdir(), "example-data-"));
});
afterEach(() => rm(folder, { recursive: true }));

/** Runs the command in a folder of its own, so that it never finds a real private file. */
function run(args: string[] = [], url = address) {
  const script = fileURLToPath(new URL("example-data.ts", import.meta.url));
  const env = {
    ...process.env,
    DATABASE_URL: url,
    TSX_TSCONFIG_PATH: fileURLToPath(new URL("../tsconfig.json", import.meta.url)),
  };
  return new Promise<{ worked: boolean; output: string }>((resolve) => {
    execFile(
      process.execPath,
      ["--import", import.meta.resolve("tsx"), script, ...args],
      { cwd: folder, env },
      (error, stdout, stderr) => {
        resolve({ worked: error === null, output: stdout + stderr });
      },
    );
  });
}

async function writePrivateFile(text: string) {
  await mkdir(join(folder, "private"));
  await writeFile(join(folder, "private", "example-data.sql"), text);
}

const oak = `begin;
insert into products (slug, name) values ('oak', 'Oak');
insert into roles (person_id, role, product_id)
select people.id, 'owner', products.id from people, products where email = 'owen@example.org';
insert into roles (person_id, role) select id, 'approver' from people where email = 'petra@example.org';
commit;`;

const productNames = async () => (await listProducts(database)).map(({ name }) => name).sort();

it("adds made-up products when there is no private file", async () => {
  const { worked, output } = await run();

  expect(output).toContain("made-up products Maple and Birch");
  expect(worked).toBe(true);
  expect(await productNames()).toEqual(["Birch", "Maple"]);
  expect(await rolesOf(database, "petra@example.org")).toEqual([{ role: "approver" }]);
  expect((await listMetrics(database)).at(-1)?.name).toBe("Books");
  // Three quarters by the owner, and one of those by the department.
  expect((await database.query("select from approvals")).rowCount).toBe(4);
});

it("runs the private file instead, after adding the made-up people", async () => {
  await writePrivateFile(oak);

  const { worked, output } = await run();

  expect(output).toContain("private/example-data.sql");
  expect(output).not.toContain("Maple");
  expect(worked).toBe(true);
  expect(await productNames()).toEqual(["Oak"]);
  expect(await listPeople(database)).toHaveLength(5);
  expect(await rolesOf(database, "owen@example.org")).toMatchObject([{ role: "owner" }]);
  // Whether the file gives these two their role, as for Petra, or not.
  expect(await rolesOf(database, "petra@example.org")).toEqual([{ role: "approver" }]);
  expect(await rolesOf(database, "adam@example.org")).toEqual([{ role: "administrator" }]);
});

it("only replaces what is there when asked to", async () => {
  await run(); // Also gives approvals, which the private file knows nothing of.
  await writePrivateFile(oak);

  const refused = await run();
  expect(refused.worked).toBe(false);
  expect(refused.output).toContain("--replace");
  expect(await productNames()).toEqual(["Birch", "Maple"]);

  expect(await run(["--replace"])).toMatchObject({ worked: true });
  expect(await productNames()).toEqual(["Oak"]);
  expect((await database.query("select from approvals")).rowCount).toBe(0);
  expect(await listMetrics(database)).toHaveLength(10);
  expect((await database.query("select from log where action like '%Maple%'")).rowCount).toBe(0);
});

it("empties nothing in a database that may be elsewhere, or for an unknown option", async () => {
  await addProduct(database, { slug: "maple", name: "Maple" });

  const elsewhere = [
    "postgres://postgres:local@database.invalid/analytics",
    `${address}&host=database.invalid`,
    // Not every program reads the same host in these two.
    "http://localhost\\@database.invalid/analytics?application_name=a b",
    " postgres://postgres:local@localhost/analytics",
  ];
  for (const url of elsewhere) {
    const { output } = await run(["--replace"], url);
    expect(output).toContain("only for a database on your own computer");
  }
  expect((await run(["--replace", "--all"])).worked).toBe(false);

  expect(await productNames()).toEqual(["Maple"]);
});

it("keeps the private file out of the log of the database", async () => {
  await writePrivateFile(
    "insert into products (slug, name) values ('oak', current_setting('log_min_messages'))",
  );

  await run();

  expect(await productNames()).toEqual(["panic"]);
});

it.each([
  ["a word that is not SQL", "select 1;\nsecret-figure 4321;", "line 2"],
  [
    "a value that is refused",
    "insert into products (slug, name) values ('4321 Secret', '')",
    "23514",
  ],
])("says nothing of what is in a private file with %s", async (_, text, place) => {
  await writePrivateFile(text);

  const { worked, output } = await run();

  expect(worked).toBe(false);
  expect(output).toContain("private/example-data.sql");
  expect(output).toContain(place);
  expect(output).not.toMatch(/secret|4321/i);
  expect(await productNames()).toEqual([]);
});
