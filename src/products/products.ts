import { createHash, randomBytes } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { maySeeFigures, type Role } from "@/people/permissions";

export async function addProduct(database: Pool, product: { slug: string; name: string }) {
  await database.query("insert into products (slug, name) values ($1, $2)", [
    product.slug,
    product.name,
  ]);
}

export interface Product {
  id: number;
  slug: string;
  name: string;
}

/** A product in the log, where the name alone could be an earlier one of another product. */
export const nameInLog = ({ name, slug }: Omit<Product, "id">) => `${name} (${slug})`;

export async function listProducts(database: Pool): Promise<Product[]> {
  const { rows } = await database.query<Product>(
    "select id, slug, name from products order by name, id",
  );
  return rows;
}

export async function findProduct(
  database: Pool | PoolClient,
  slug: string,
): Promise<Product | undefined> {
  const { rows } = await database.query<Product>(
    "select id, slug, name from products where slug = $1",
    [slug],
  );
  return rows[0];
}

/** The products whose figures someone with these roles may see. */
export const listVisibleProducts = async (database: Pool, roles: Role[]) =>
  (await listProducts(database)).filter(({ id }) => maySeeFigures(roles, id));

interface NewToken {
  /** The number in the list of tokens. */
  id: number;
  /** The token itself, which can't be shown again. */
  token: string;
}

/** Makes a token that lets its holder send and read the figures of one product. */
export async function createToken(database: Pool | PoolClient, slug: string): Promise<NewToken> {
  const token = `lta_${randomBytes(32).toString("base64url")}`;
  const { rows } = await database.query<{ id: number }>(
    `insert into product_tokens (product_id, hash) select id, $2 from products where slug = $1
    returning id`,
    [slug, hashOf(token)],
  );
  if (!rows[0]) throw new Error(`There is no product ${slug}.`);
  return { id: rows[0].id, token };
}

interface Token {
  id: number;
  productId: number;
  /** The product's name in web addresses. */
  slug: string;
}

/** Finds a token and notes that it is used now, unless it is withdrawn or was never made. */
export async function checkToken(database: Pool, token: string): Promise<Token | undefined> {
  const { rows } = await database.query<Token>(
    `update product_tokens as token
    set last_used_at = now()
    from products as product
    where product.id = token.product_id and token.hash = $1 and token.withdrawn_at is null
    returning token.id, product.id as "productId", product.slug`,
    [hashOf(token)],
  );
  return rows[0];
}

export interface ListedToken {
  id: number;
  created_at: Date;
  last_used_at: Date | null;
  withdrawn_at: Date | null;
}

export async function listTokens(
  database: Pool | PoolClient,
  productId: number,
): Promise<ListedToken[]> {
  const { rows } = await database.query<ListedToken>(
    `select id, created_at, last_used_at, withdrawn_at
    from product_tokens
    where product_id = $1
    order by id`,
    [productId],
  );
  return rows;
}

export async function withdrawToken(database: Pool | PoolClient, id: number) {
  const { rowCount } = await database.query(
    "update product_tokens set withdrawn_at = now() where id = $1 and withdrawn_at is null",
    [id],
  );
  if (rowCount === 0) throw new Error(`There is no token ${String(id)} in use.`);
}

// A plain hash is enough: nobody can guess 32 random bytes, unlike a password.
const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");
