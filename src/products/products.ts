import { createHash, randomBytes } from "node:crypto";
import type { Pool } from "pg";

export async function addProduct(database: Pool, product: { id: string; name: string }) {
  await database.query("insert into products (id, name) values ($1, $2)", [
    product.id,
    product.name,
  ]);
}

/** Makes a token that lets its holder send figures for one product. It can't be shown again. */
export async function createToken(database: Pool, productId: string): Promise<string> {
  const token = `lta_${randomBytes(32).toString("base64url")}`;
  await database.query("insert into product_tokens (product_id, hash) values ($1, $2)", [
    productId,
    hashOf(token),
  ]);
  return token;
}

/** The id of the product that a token belongs to, unless it is withdrawn or was never made. */
export async function productOfToken(database: Pool, token: string): Promise<string | undefined> {
  const { rows } = await database.query<{ product_id: string }>(
    "select product_id from product_tokens where hash = $1 and withdrawn_at is null",
    [hashOf(token)],
  );
  return rows[0]?.product_id;
}

interface ListedToken {
  id: number;
  created_at: Date;
  withdrawn_at: Date | null;
}

export async function listTokens(database: Pool, productId: string): Promise<ListedToken[]> {
  const { rows } = await database.query<ListedToken>(
    "select id, created_at, withdrawn_at from product_tokens where product_id = $1 order by id",
    [productId],
  );
  return rows;
}

export async function withdrawToken(database: Pool, id: number) {
  const { rowCount } = await database.query(
    "update product_tokens set withdrawn_at = now() where id = $1 and withdrawn_at is null",
    [id],
  );
  if (rowCount === 0) throw new Error(`There is no token ${String(id)} in use.`);
}

// A plain hash is enough: nobody can guess 32 random bytes, unlike a password.
const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");
