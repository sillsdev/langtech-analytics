import { beforeAll, describe, expect, it } from "vitest";
import { testDatabase } from "@/database/testing";
import { addProduct, createToken, listTokens, productOfToken, withdrawToken } from "./products";

const database = await testDatabase();

beforeAll(async () => {
  await addProduct(database, { id: "maple", name: "Maple" });
  await addProduct(database, { id: "birch", name: "Birch" });
});

describe("a product", () => {
  it("can't be added twice", async () => {
    await expect(addProduct(database, { id: "maple", name: "Other" })).rejects.toThrow();
  });

  it.each(["Maple", "ma ple", "maple/x", "-maple", ""])("can't have the id '%s'", async (id) => {
    await expect(addProduct(database, { id, name: "Maple" })).rejects.toThrow();
  });
});

describe("a token", () => {
  it("belongs to the product it was made for", async () => {
    const token = await createToken(database, "maple");

    expect(await productOfToken(database, token)).toBe("maple");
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

    expect(await productOfToken(database, old)).toBeUndefined();
    expect(await productOfToken(database, next)).toBe("birch");
  });

  it.each(["", "lta_", "lta_" + "a".repeat(43), "' or 1=1 --"])(
    "that nobody made is refused: '%s'",
    async (token) => {
      expect(await productOfToken(database, token)).toBeUndefined();
    },
  );

  it("can't be made for a product that doesn't exist", async () => {
    await expect(createToken(database, "oak")).rejects.toThrow();
  });

  it("can't be withdrawn when it doesn't exist", async () => {
    await expect(withdrawToken(database, 999)).rejects.toThrow("no token 999 in use");
  });
});
