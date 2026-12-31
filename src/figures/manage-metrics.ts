import type { Pool, PoolClient } from "pg";
import { transaction } from "@/database/database";
import { isPlainLine, writeLog } from "@/people/log";
import { rolesOf } from "@/people/people";
import { mayManage, type Role } from "@/people/permissions";
import { findProduct, listVisibleProducts, type Product } from "@/products/products";
import { topics, withAverage, type Metric, type Topic } from "./figures";
import { listMetrics } from "./storage";

/** What each metric means that someone with these roles may see, with its product if it has one. */
export async function loadDefinitions(database: Pool, roles: Role[]) {
  const products = await listVisibleProducts(database, roles);
  const metrics = await listMetrics(
    database,
    products.map(({ id }) => id),
  );
  return withAverage(metrics).map((metric) => ({
    ...metric,
    product: products.find(({ id }) => id === metric.productId),
  }));
}

/** A metric that someone with these roles may change, or undefined. */
export async function loadMetric(database: Pool, roles: Role[], id: number) {
  if (!mayManage(roles)) return undefined;
  const metric = (await loadDefinitions(database, roles)).find((found) => canChange(found, id));
  return metric && { ...metric, hasFigures: await hasFigures(database, metric) };
}

/** The metrics that were there from the start are described in `openapi.json`, so they stay. */
const canChange = (metric: Metric, id: number) => metric.id === id && metric.addedAt !== null;

/** A metric as someone typed it. */
export interface Typed {
  apiName: string;
  name: string;
  counts: string;
  about: string;
  /** Whether months add up: yes or no. */
  addsUp: string;
}

interface Texts {
  apiName: string;
  name: string;
  counts: string;
  about: Topic;
  addsUp: boolean;
}

/** Adds a metric that products can send from now on. */
export function addMetric(
  database: Pool,
  // The product as its name in web addresses, or empty for all products. This can't change later.
  { by, product: slug, ...typed }: Typed & { by: string; product: string },
) {
  return changeMetrics(database, by, async (client) => {
    const product = slug === "" ? undefined : await findProduct(client, slug);
    if (slug !== "" && !product) return "refused";
    const texts = readTexts(typed);
    if (typeof texts === "string") return texts;
    const productId = product?.id ?? null;
    const taken = await whatIsTaken(client, texts, productId);
    if (taken) return taken;

    const { apiName, name, counts, about, addsUp } = texts;
    await client.query(
      `insert into metrics (product_id, api_name, name, counts, about, adds_up)
      values ($1, $2, $3, $4, $5, $6)`,
      [productId, apiName, name, counts, about, addsUp],
    );
    const scope = product ? `of ${nameOf(product)}` : "for all products";
    await writeLog(
      client,
      by,
      `added the metric ${name} (${apiName}) ${scope}: “${counts}”, about ${about}, months add up: ${yesOrNo(addsUp)}`,
    );
    return "saved";
  });
}

/** Changes the texts of a metric, and how products send it as long as no figures came in. */
export function changeMetric(
  database: Pool,
  { by, id, ...typed }: Typed & { by: string; id: number },
) {
  return changeMetrics(database, by, async (client) => {
    const metric = (await listMetrics(client)).find((found) => canChange(found, id));
    if (!metric) return "refused";
    const texts = readTexts(typed);
    if (typeof texts === "string") return texts;
    const isSentOtherwise = texts.apiName !== metric.apiName || texts.addsUp !== metric.addsUp;
    if (isSentOtherwise && (await hasFigures(client, metric))) return "has figures";
    const taken = await whatIsTaken(client, texts, metric.productId, id);
    if (taken) return taken;

    const { apiName, name, counts, about, addsUp } = texts;
    await client.query(
      `update metrics set api_name = $2, name = $3, counts = $4, about = $5, adds_up = $6
      where id = $1`,
      [id, apiName, name, counts, about, addsUp],
    );
    await client.query(
      `update metric_settings set metric = $2
      where metric = $1 and ($3::integer is null or product_id = $3)`,
      [metric.apiName, apiName, metric.productId],
    );
    await logChanges(client, by, metric, texts);
    return "saved";
  });
}

async function logChanges(client: PoolClient, by: string, metric: Metric, to: Texts) {
  const product = (
    await client.query<Product>("select slug, name from products where id = $1", [metric.productId])
  ).rows[0];
  const scope = product ? `of ${nameOf(product)}` : "for all products";
  const changes = [
    ["the name in the API", metric.apiName, to.apiName],
    ["the name", metric.name, to.name],
    ["what it counts", metric.counts, to.counts],
    ["what it is about", metric.about, to.about],
    ["whether months add up", yesOrNo(metric.addsUp), yesOrNo(to.addsUp)],
  ] as const;
  for (const [what, before, after] of changes) {
    if (before === after) continue;
    const action = `changed ${what} of the metric ${metric.name} (${metric.apiName}) ${scope} from “${before}” to “${after}”`;
    await writeLog(client, by, action);
  }
}

/** Changes the metrics while nobody else does and no figures arrive, if this person may do so then. */
function changeMetrics<Result>(
  database: Pool,
  by: string,
  work: (client: PoolClient) => Promise<Result>,
): Promise<Result | "refused"> {
  return transaction(database, async (client) => {
    // Before anything waits, so that nobody without this role can hold up others.
    if (!mayManage(await rolesOf(client, by))) return "refused";
    await client.query("lock table metrics in exclusive mode");
    // And again, because someone can lose their role while this waits.
    if (!mayManage(await rolesOf(client, by))) return "refused";
    return work(client);
  });
}

function readTexts(typed: Typed) {
  const { apiName } = typed;
  if (apiName.length > 50 || !/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/.test(apiName)) {
    return "name in the API not allowed";
  }
  const name = typed.name.trim();
  if (!isPlainLine(name, 100)) return "name not allowed";
  const counts = typed.counts.trim();
  if (!isPlainLine(counts, 500)) return "text not allowed";
  const about = topics.find((topic) => topic === typed.about);
  if (!about || !["yes", "no"].includes(typed.addsUp)) return "refused";
  return { apiName, name, counts, about, addsUp: typed.addsUp === "yes" };
}

/**
 * Which name is in use by a metric that someone sees next to this one: another one of the same product,
 * or one for all products.
 */
async function whatIsTaken(
  client: PoolClient,
  { apiName, name }: Texts,
  productId: number | null,
  exceptId?: number,
) {
  const others = withAverage(await listMetrics(client)).filter(
    (other) =>
      other.id !== exceptId &&
      (productId === null || other.productId === null || other.productId === productId),
  );
  // Every object in JavaScript has a "constructor", so a figure with that name would never be missing.
  if (apiName === "constructor" || others.some((other) => other.apiName === apiName)) {
    return "name in the API taken";
  }
  const isSame = (other: Metric) => other.name.toLowerCase() === name.toLowerCase();
  return others.some(isSame) ? "name taken" : undefined;
}

/** Whether a product ever sent a figure for this metric. */
async function hasFigures(database: Pool | PoolClient, { apiName, productId }: Metric) {
  const { rowCount } = await database.query(
    `select from figures join submissions on id = submission_id
    where metric = $1 and ($2::integer is null or product_id = $2)
    limit 1`,
    [apiName, productId],
  );
  return rowCount !== 0;
}

const yesOrNo = (value: boolean) => (value ? "yes" : "no");

const nameOf = ({ name, slug }: { name: string; slug: string }) => `${name} (${slug})`;
