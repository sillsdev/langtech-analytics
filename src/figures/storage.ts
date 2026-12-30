import type { Pool, PoolClient } from "pg";
import { transaction } from "@/database/database";
import type { Period } from "@/periods/period";
import type { Sender } from "@/products/access";
import { sameFigures, type Figures } from "./figures";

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
