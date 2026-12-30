import { beforeAll, describe, expect, it } from "vitest";
import { testDatabase } from "@/database/testing";
import {
  addProduct,
  checkToken,
  createToken,
  listProducts,
  listTokens,
  withdrawToken,
} from "./products";

const database = await testDatabase();

beforeAll(async () => {
  await addProduct(database, { slug: "maple", name: "Maple" });
  await addProduct(database, { slug: "birch", name: "Birch" });
});

it("products are listed by name, each with its own id", async () => {
  const { rows } = await database.query<{ id: number }>("select id from products order by slug");

  expect(await listProducts(database)).toEqual([
    { id: rows[0]?.id, slug: "birch", name: "Birch" },
    { id: rows[1]?.id, slug: "maple", name: "Maple" },
  ]);
});

describe("a product", () => {
  it("can't be added twice", async () => {
    await expect(addProduct(database, { slug: "maple", name: "Other" })).rejects.toThrow();
  });

  it.each(["Maple", "ma ple", "maple/x", "-maple", ""])(
    "can't have '%s' in its address",
    async (slug) => {
      await expect(addProduct(database, { slug, name: "Maple" })).rejects.toThrow();
    },
  );
});

it("a product keeps its tokens when its name and address change", async () => {
  await addProduct(database, { slug: "old-name", name: "Old name" });
  const token = await createToken(database, "old-name");
  const before = await checkToken(database, token);

  await database.query(
    "update products set slug = 'new-name', name = 'New name' where slug = 'old-name'",
  );

  expect(await checkToken(database, token)).toEqual({ ...before, slug: "new-name" });
});

describe("a token", () => {
  it("belongs to the product it was made for", async () => {
    const token = await createToken(database, "maple");

    expect(await checkToken(database, token)).toMatchObject({ slug: "maple" });
  });

  it("is long, random and easy to recognize for scanners", async () => {
    const first = await createToken(database, "maple");
    const second = await createToken(database, "maple");

    expect(first).toMatch(/^lta_[A-Za-z0-9_-]{43}$/);
    expect(first).not.toBe(second);
  });

  it("is not in the database, only a hash of it", async () => {
    const token = await createToken(database, "maple");
    const { rows } = await database.query<{ hash: string }>("select hash from product_tokens");

    expect(rows.length).toBeGreaterThan(0);
    for (const { hash } of rows) expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(rows)).not.toContain(token.slice("lta_".length));
  });

  it("stops working at once when it is withdrawn, while a newer one goes on", async () => {
    const old = await createToken(database, "birch");
    const next = await createToken(database, "birch");
    const [listed] = await listTokens(database, "birch");
    if (!listed) throw new Error("The token is not in the list.");

    await withdrawToken(database, listed.id);

    expect(await checkToken(database, old)).toBeUndefined();
    expect(await checkToken(database, next)).toMatchObject({ slug: "birch" });
  });

  it("shows when it was last used, and no longer changes once it is withdrawn", async () => {
    await addProduct(database, { slug: "willow", name: "Willow" });
    const token = await createToken(database, "willow");
    const lastUsed = async () => (await listTokens(database, "willow"))[0]?.last_used_at;
    // Two uses can fall in the same millisecond, so each new time is compared with this old one.
    const longAgo = new Date("2026-01-01T00:00:00Z");
    const setLongAgo = () =>
      database.query("update product_tokens set last_used_at = $1", [longAgo]);
    expect(await lastUsed()).toBeNull();

    const used = await checkToken(database, token);
    expect(await lastUsed()).toBeInstanceOf(Date);

    await setLongAgo();
    await checkToken(database, token);
    expect(Number(await lastUsed())).toBeGreaterThan(Number(longAgo));

    await setLongAgo();
    await withdrawToken(database, used?.id ?? 0);
    await checkToken(database, token);
    expect(await lastUsed()).toEqual(longAgo);
  });

  it.each(["", "lta_", "lta_" + "a".repeat(43), "' or 1=1 --"])(
    "that nobody made is refused: '%s'",
    async (token) => {
      expect(await checkToken(database, token)).toBeUndefined();
    },
  );

  it("can't be made for a product that doesn't exist", async () => {
    await expect(createToken(database, "oak")).rejects.toThrow("no product oak");
  });

  it("can't be listed for a product that doesn't exist", async () => {
    await expect(listTokens(database, "oak")).rejects.toThrow("no product oak");
  });

  it("can't be withdrawn when it doesn't exist", async () => {
    await expect(withdrawToken(database, 999)).rejects.toThrow("no token 999 in use");
  });
});
