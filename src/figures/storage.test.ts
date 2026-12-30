import { beforeAll, describe, expect, it } from "vitest";
import { testDatabase } from "@/database/testing";
import { addProduct, createToken } from "@/products/products";

// The API refuses all of this too. The database is the second lock, also for figures that will come in
// another way, such as an import.

const database = await testDatabase();

beforeAll(async () => {
  await addProduct(database, { slug: "maple", name: "Maple" });
  await addProduct(database, { slug: "birch", name: "Birch" });
  await createToken(database, "maple");
});

const submit = (kind: string, firstDay: string) =>
  database.query(
    `insert into submissions (product_id, period_kind, period_first_day)
    select id, $1, $2 from products where slug = 'maple'
    returning id`,
    [kind, firstDay],
  );

describe("the database", () => {
  it.each([
    ["day", "2026-10-15"],
    ["week", "2026-10-12"],
    ["week", "2026-12-28"],
    ["month", "2026-10-01"],
    ["quarter", "2026-10-01"],
    ["quarter", "2027-07-01"],
  ])("accepts a %s that starts on %s", async (kind, firstDay) => {
    expect((await submit(kind, firstDay)).rowCount).toBe(1);
  });

  it.each([
    ["week", "2026-10-13"],
    ["month", "2026-10-15"],
    ["quarter", "2026-11-01"],
    ["year", "2026-01-01"],
  ])("refuses a %s that starts on %s", async (kind, firstDay) => {
    await expect(submit(kind, firstDay)).rejects.toThrow("check constraint");
  });

  it("accepts figures with a token of the same product, and refuses another one's", async () => {
    const submitFor = (slug: string) =>
      database.query(
        `insert into submissions (product_id, period_kind, period_first_day, token_id)
        select products.id, 'day', '2026-10-16', product_tokens.id
        from products, product_tokens
        where slug = $1`,
        [slug],
      );

    expect((await submitFor("maple")).rowCount).toBe(1);
    await expect(submitFor("birch")).rejects.toThrow("foreign key");
  });

  it.each(["-1", "9007199254740992"])("refuses the value %s", async (value) => {
    const work = database.query(
      "insert into figures (submission_id, metric, value) select min(id), 'downloads', $1 from submissions",
      [value],
    );

    await expect(work).rejects.toThrow("check constraint");
  });
});
