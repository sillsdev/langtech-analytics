import type { Pool, PoolClient } from "pg";
import { transaction } from "@/database/database";
import type { Period } from "@/periods/period";
import { sameFigures, type Figures } from "./figures";

/** Stores what a product sent for a period. Earlier figures are kept, but no longer count. */
export async function storeFigures(
  database: Pool,
  productId: number,
  period: Period,
  sent: Figures,
) {
  await transaction(database, async (client) => {
    // One at a time per product, or two equal requests at the same moment would both be stored.
    await client.query("select from products where id = $1 for update", [productId]);

    const current = await currentFigures(client, productId, period);
    if (current && sameFigures(current, sent)) return;

    await client.query(
      `with submission as (
        insert into submissions (product_id, period_kind, period_first_day)
        values ($1, $2, $3)
        returning id
      )
      insert into figures (submission_id, metric, value)
      select submission.id, sent.key, sent.value::bigint
      from submission, json_each_text($4) as sent`,
      [productId, period.kind, period.firstDay, JSON.stringify(sent)],
    );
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
