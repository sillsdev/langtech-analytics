import { createHash, randomBytes } from "node:crypto";
import type { Pool } from "pg";

interface Product {
  id: number;
  /** The name in web addresses, such as `scriptureforge`. */
  slug: string;
}

export async function addProduct(database: Pool, product: { slug: string; name: string }) {
  await database.query("insert into products (slug, name) values ($1, $2)", [
    product.slug,
    product.name,
  ]);
}

/**
 * Makes a token that lets its holder send and read the figures of one product. It can't be shown
 * again.
 */
export async function createToken(database: Pool, slug: string): Promise<string> {
  const token = `lta_${randomBytes(32).toString("base64url")}`;
  const { rowCount } = await database.query(
    "insert into product_tokens (product_id, hash) select id, $2 from products where slug = $1",
    [slug, hashOf(token)],
  );
  if (rowCount === 0) throw noProduct(slug);
  return token;
}

/** The product that a token belongs to, unless the token is withdrawn or was never made. */
export async function productOfToken(database: Pool, token: string): Promise<Product | undefined> {
  const { rows } = await database.query<Product>(
    `select products.id, products.slug
    from product_tokens join products on products.id = product_tokens.product_id
    where hash = $1 and withdrawn_at is null`,
    [hashOf(token)],
  );
  return rows[0];
}

interface ListedToken {
  id: number;
  created_at: Date;
  withdrawn_at: Date | null;
}

export async function listTokens(database: Pool, slug: string): Promise<ListedToken[]> {
  const { rows: products } = await database.query<{ id: number }>(
    "select id from products where slug = $1",
    [slug],
  );
  if (!products[0]) throw noProduct(slug);
  const { rows } = await database.query<ListedToken>(
    "select id, created_at, withdrawn_at from product_tokens where product_id = $1 order by id",
    [products[0].id],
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

const noProduct = (slug: string) => new Error(`There is no product ${slug}.`);
