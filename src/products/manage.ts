import type { Pool, PoolClient } from "pg";
import { transaction } from "@/database/database";
import {
  isMetric,
  isSetting,
  metricDetails,
  metrics,
  type Metric,
  type Setting,
} from "@/figures/figures";
import { figuresBetween, lastArrivals, metricSettings } from "@/figures/storage";
import { isPlainLine, writeLog } from "@/people/log";
import { listOwners, rolesOf } from "@/people/people";
import { mayChangeSettings, mayManage, type Role } from "@/people/permissions";
import { lastEndedQuarter, moveQuarter } from "@/periods/period";
import {
  createToken,
  findProduct,
  listProducts,
  listTokens,
  withdrawToken,
  type Product,
} from "./products";

/** All products, or undefined for someone who may not manage anything about them. */
export async function loadProducts(database: Pool, roles: Role[]) {
  if (!mayChangeSettings(roles)) return undefined;
  const owners = await listOwners(database);
  const arrivals = await lastArrivals(database);
  const products = (await listProducts(database)).map(({ id, slug, name }) => ({
    slug,
    name,
    owners: owners.get(id) ?? [],
    lastArrival: arrivals.get(id) ?? null,
  }));
  return { products, mayManage: mayManage(roles) };
}

interface Asked {
  roles: Role[];
  /** The product as it was typed in the address. */
  product: string;
  now: Date;
}

/**
 * What can be changed about a product, or undefined when there is no such product or this person may
 * not know. The tokens are only there for someone who may manage them.
 */
export async function loadProduct(database: Pool, { roles, product: slug, now }: Asked) {
  if (!mayChangeSettings(roles)) return undefined;
  const product = await findProduct(database, slug);
  if (!product) return undefined;

  const settingOf = await loadSettings(database, product.id);
  const last = lastEndedQuarter(now);
  const [from, until] = [moveQuarter(last, -1), moveQuarter(last, 1)];
  const sent = (await figuresBetween(database, [product.id], from, until)).get(product.id) ?? [];
  const settings = metrics.map((metric) => {
    const setting = settingOf(metric);
    const isSentAnyway =
      setting === "not applicable" && sent.some(({ figures }) => figures[metric] !== undefined);
    return { metric, name: metricDetails[metric].name, setting, isSentAnyway };
  });
  const tokens = mayManage(roles) ? await listTokens(database, product.id) : undefined;
  return { product, settings, tokens };
}

interface NewProduct {
  /** The email address of who does this. */
  by: string;
  /** The name in web addresses. It can't change later. */
  slug: string;
  name: string;
}

/** Adds a product. Every metric is required until someone changes that. */
export function addNewProduct(database: Pool, { by, slug, name: typed }: NewProduct) {
  return transaction(database, async (client) => {
    if (!mayManage(await rolesOf(client, by))) return "refused";
    if (!isSlug(slug)) return "address not allowed";
    const name = typed.trim();
    if (!isName(name)) return "name not allowed";

    const { rowCount } = await client.query(
      "insert into products (slug, name) values ($1, $2) on conflict do nothing",
      [slug, name],
    );
    if (rowCount === 0) {
      const sameSlug = await client.query("select from products where slug = $1", [slug]);
      return sameSlug.rowCount === 0 ? "name taken" : "address taken";
    }
    await writeLog(client, by, `added the product ${nameOf({ name, slug })}`);
    return "added";
  });
}

interface Change {
  /** The email address of who does this. */
  by: string;
  /** The product's name in web addresses. */
  product: string;
}

/** Changes the name that people read. */
export function renameProduct(database: Pool, change: Change & { name: string }) {
  return changeProduct(database, change, mayManage, async (client, product) => {
    const name = change.name.trim();
    if (!isName(name)) return "name not allowed";
    if (name === product.name) return "renamed";

    const { rowCount } = await client.query(
      "select from products where lower(name) = lower($1) and id <> $2",
      [name, product.id],
    );
    if (rowCount !== 0) return "name taken";

    await client.query("update products set name = $2 where id = $1", [product.id, name]);
    const action = `changed the name of the product ${product.slug} from ${product.name} to ${name}`;
    await writeLog(client, change.by, action);
    return "renamed";
  });
}

/** Makes a token. This is the only moment at which anyone can see it. */
export const makeToken = (database: Pool, change: Change) =>
  changeProduct(database, change, mayManage, async (client, product) => {
    const made = await createToken(client, product.slug);
    await writeLog(client, change.by, `made token ${String(made.id)} for ${nameOf(product)}`);
    return made;
  });

/** Withdraws a token of this product. Whoever has it can't send or read figures from then on. */
export const stopToken = (database: Pool, change: Change & { id: number }) =>
  changeProduct(database, change, mayManage, async (client, product) => {
    const { by, id } = change;
    const tokens = await listTokens(client, product.id);
    if (!tokens.some((token) => token.id === id && !token.withdrawn_at)) return "not in use";

    await withdrawToken(client, id);
    await writeLog(client, by, `withdrew token ${String(id)} of ${nameOf(product)}`);
    return "withdrawn";
  });

interface SettingChange {
  metric: string;
  /** The setting that this person saw. */
  from: string;
  to: string;
}

/**
 * Changes which metrics a product has to send: all of these changes, or none when someone else changed
 * one of the settings to something else in the meantime.
 */
export async function changeSettings(
  database: Pool,
  change: Change & { changes: SettingChange[] },
) {
  const changes: { metric: Metric; from: Setting; to: Setting }[] = [];
  for (const { metric, from, to } of change.changes) {
    if (!isMetric(metric) || !isSetting(from) || !isSetting(to)) return "refused";
    if (from !== to) changes.push({ metric, from, to });
  }
  return changeProduct(database, change, mayChangeSettings, async (client, product) => {
    const settingOf = await loadSettings(client, product.id);
    // Someone else can have made the same change, and then there is nothing left to do.
    const open = changes.filter(({ metric, to }) => settingOf(metric) !== to);
    if (open.some(({ metric, from }) => settingOf(metric) !== from)) return "changed since";

    for (const { metric, from, to } of open) {
      await storeSetting(client, product.id, metric, to);
      const { name } = metricDetails[metric];
      await writeLog(
        client,
        change.by,
        `changed ${name} of ${nameOf(product)} from ${from} to ${to}`,
      );
    }
    return "saved";
  });
}

/** Finds the setting of each metric of a product. Only the ones that are not required are stored. */
async function loadSettings(database: Pool | PoolClient, productId: number) {
  const stored = (await metricSettings(database, [productId])).get(productId) ?? {};
  return (metric: Metric): Setting => stored[metric] ?? "required";
}

async function storeSetting(client: PoolClient, productId: number, metric: Metric, to: Setting) {
  if (to === "required") {
    await client.query("delete from metric_settings where product_id = $1 and metric = $2", [
      productId,
      metric,
    ]);
    return;
  }
  await client.query(
    `insert into metric_settings (product_id, metric, setting) values ($1, $2, $3)
    on conflict (product_id, metric) do update set setting = excluded.setting`,
    [productId, metric, to],
  );
}

/** Changes a product while nothing else can, when this person may do so at that moment. */
function changeProduct<Result>(
  database: Pool,
  { by, product: slug }: Change,
  mayChange: (roles: Role[]) => boolean,
  work: (client: PoolClient, product: Product) => Promise<Result>,
): Promise<Result | "refused"> {
  return transaction(database, async (client) => {
    // Before the product is looked up, or waiting would show someone that it exists.
    if (!mayChange(await rolesOf(client, by))) return "refused";
    const { rows } = await client.query<Product>(
      "select id, slug, name from products where slug = $1 for update",
      [slug],
    );
    // And again, because someone can lose their role while this waits.
    if (!rows[0] || !mayChange(await rolesOf(client, by))) return "refused";
    return work(client, rows[0]);
  });
}

const isSlug = (text: string) => text.length <= 50 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(text);

const isName = (text: string) => isPlainLine(text, 100);

const nameOf = ({ name, slug }: Omit<Product, "id">) => `${name} (${slug})`;
