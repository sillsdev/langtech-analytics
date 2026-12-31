import type { Pool, PoolClient } from "pg";
import type { Period } from "@/periods/period";
import type { Figures, Metric, Settings } from "./figures";
import type { Sent } from "./quarter";

/**
 * The metrics for all products, and then those of these products only. Without a list of products: those
 * of every product.
 */
export async function listMetrics(
  database: Pool | PoolClient,
  productIds?: number[],
): Promise<Metric[]> {
  const { rows } = await database.query<Metric>(
    `select id, product_id as "productId", api_name as "apiName", name, counts, about,
      adds_up as "addsUp", added_at as "addedAt"
    from metrics
    where product_id is null or $1::integer[] is null or product_id = any($1)
    order by product_id is not null, id`,
    [productIds],
  );
  return rows;
}

/**
 * Keeps the metrics as they are until this transaction ends, because figures and settings point to a
 * metric by its name in the API. Others can do the same at that time. Call it before locking a product,
 * or two transactions could wait for each other.
 */
export async function keepMetrics(client: PoolClient) {
  await client.query("lock table metrics in row share mode");
}

/** The figures that count now, or undefined when the product sent nothing for the period. */
export async function currentFigures(
  database: Pool | PoolClient,
  productId: number,
  period: Period,
): Promise<Figures | undefined> {
  const { rows } = await database.query<{ figures: Figures }>(
    `select json_object_agg(metric, value) as figures
    from figures
    where submission_id = (
      select id from submissions
      where product_id = $1 and period_kind = $2 and period_first_day = $3
      order by id desc
      limit 1
    )
    group by submission_id`,
    [productId, period.kind, period.firstDay],
  );
  return rows[0]?.figures;
}

/**
 * What counts now for each day, month and quarter that starts from the first period up to the second,
 * for each of these products. Without weeks, because those are never added up.
 */
export async function figuresBetween(
  database: Pool | PoolClient,
  productIds: number[],
  from: Period,
  until: Period,
  /** To see what counted earlier: leaves out what arrived after this submission. */
  upTo: number | null = null,
): Promise<Map<number, Sent[]>> {
  const { rows } = await database.query<{ productId: number; sent: Sent[] }>(
    `with current as (
      select distinct on (product_id, period_kind, period_first_day)
        id, product_id, period_kind, period_first_day, token_id, received_at
      from submissions
      where product_id = any($1)
        and period_kind in ('day', 'month', 'quarter')
        and period_first_day >= $2 and period_first_day < $3
        and ($4::integer is null or id <= $4)
      order by product_id, period_kind, period_first_day, id desc
    )
    select product_id as "productId", json_agg(json_build_object(
      'period', json_build_object('kind', period_kind, 'firstDay', period_first_day),
      'source', case when token_id is null then 'Other source' else 'API' end,
      'receivedOn', (received_at at time zone 'UTC')::date,
      'figures', (
        select json_object_agg(metric, value) from figures where submission_id = current.id
      )
    )) as sent
    from current
    group by product_id`,
    [productIds, from.firstDay, until.firstDay, upTo],
  );
  return new Map(rows.map(({ productId, sent }) => [productId, sent]));
}

/** The first day for which we have figures of each of these products, apart from weeks. */
export async function firstDays(database: Pool, productIds: number[]) {
  const { rows } = await database.query<{ productId: number; day: string }>(
    `select product_id as "productId", min(period_first_day)::text as day
    from submissions
    where product_id = any($1) and period_kind <> 'week'
    group by product_id`,
    [productIds],
  );
  return new Map(rows.map(({ productId, day }) => [productId, day]));
}

/** The day on which new or changed figures last arrived, for each product that has any. */
export async function lastArrivals(database: Pool) {
  const { rows } = await database.query<{ productId: number; day: string }>(
    `select product_id as "productId", (max(received_at) at time zone 'UTC')::date::text as day
    from submissions
    group by product_id`,
  );
  return new Map(rows.map(({ productId, day }) => [productId, day]));
}

/** The settings that someone chose, for each of these products that has any. */
export async function metricSettings(database: Pool | PoolClient, productIds: number[]) {
  const { rows } = await database.query<{ productId: number; settings: Settings }>(
    `select product_id as "productId", json_object_agg(metric, setting) as settings
    from metric_settings
    where product_id = any($1)
    group by product_id`,
    [productIds],
  );
  return new Map(rows.map(({ productId, settings }) => [productId, settings]));
}
