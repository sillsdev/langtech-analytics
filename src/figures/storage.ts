import type { Pool, PoolClient } from "pg";
import { transaction } from "@/database/database";
import type { Period } from "@/periods/period";
import type { Sender } from "@/products/access";
import { sameFigures, type Figures } from "./figures";
import type { Sent } from "./quarter";

/**
 * Stores what a product sent for a period. Earlier figures are kept, but no longer count. Stores
 * nothing and returns false when the token is no longer valid.
 */
export async function storeFigures(
  database: Pool,
  { productId, tokenId }: Sender,
  period: Period,
  sent: Figures,
): Promise<boolean> {
  return transaction(database, async (client) => {
    // One at a time per product, or two equal requests at the same moment would both be stored.
    await client.query("select from products where id = $1 for update", [productId]);

    // A request can take a while to arrive, and its token may be withdrawn in that time.
    const { rowCount } = await client.query(
      "select from product_tokens where id = $1 and withdrawn_at is null for share",
      [tokenId],
    );
    if (rowCount === 0) return false;

    const current = await currentFigures(client, productId, period);
    if (current && sameFigures(current, sent)) return true;

    await client.query(
      `with submission as (
        insert into submissions (product_id, period_kind, period_first_day, token_id)
        values ($1, $2, $3, $4)
        returning id
      )
      insert into figures (submission_id, metric, value)
      select submission.id, sent.key, sent.value::bigint
      from submission, json_each_text($5) as sent`,
      [productId, period.kind, period.firstDay, tokenId, JSON.stringify(sent)],
    );
    return true;
  });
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
  database: Pool,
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

type Setting = "desired" | "not applicable";

/** For each of these products, the metrics that it doesn't have to send, and why. */
export async function metricSettings(database: Pool, productIds: number[]) {
  const { rows } = await database.query<{ productId: number; settings: Record<string, Setting> }>(
    `select product_id as "productId", json_object_agg(metric, setting) as settings
    from metric_settings
    where product_id = any($1)
    group by product_id`,
    [productIds],
  );
  return new Map(rows.map(({ productId, settings }) => [productId, settings]));
}
