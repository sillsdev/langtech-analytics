import type { Pool, PoolClient } from "pg";
import { transaction } from "@/database/database";
import { moveQuarter, periodAddress, quarterOf, type Period } from "@/periods/period";
import type { Sender } from "@/products/access";
import { approvalStates } from "./approval";
import { sameFigures, type Figures } from "./figures";
import { changedFigures } from "./quarter";
import { currentFigures, figuresBetween } from "./storage";

/** Final: the figures would change a quarter that the department approved. */
export type Stored = "stored" | "token withdrawn" | "final";

/**
 * Stores what a product sent for a period. Earlier figures are kept, but no longer count. Unless the
 * answer is "stored", nothing changed.
 */
export async function storeFigures(
  database: Pool,
  { productId, tokenId }: Sender,
  period: Period,
  sent: Figures,
): Promise<Stored> {
  return transaction(database, async (client) => {
    // One at a time per product, or two equal requests at the same moment would both be stored, and
    // figures could arrive while someone approves the quarter.
    await client.query("select from products where id = $1 for update", [productId]);

    // A request can take a while to arrive, and its token may be withdrawn in that time.
    const { rowCount } = await client.query(
      "select from product_tokens where id = $1 and withdrawn_at is null for share",
      [tokenId],
    );
    if (rowCount === 0) return "token withdrawn";

    const current = await currentFigures(client, productId, period);
    if (current && sameFigures(current, sent)) return "stored";
    if (await changesFinalQuarter(client, productId, period, sent)) return "final";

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
    return "stored";
  });
}

async function changesFinalQuarter(
  client: PoolClient,
  productId: number,
  period: Period,
  figures: Figures,
): Promise<boolean> {
  const quarter = quarterOf(new Date(period.firstDay));
  const state = (await approvalStates(client, [productId], quarter)).get(productId);
  if (state?.status !== "department approved") return false;

  const until = moveQuarter(quarter, 1);
  const before = (await figuresBetween(client, [productId], quarter, until)).get(productId) ?? [];
  const address = periodAddress(period);
  const after = [
    ...before.filter((sent) => periodAddress(sent.period) !== address),
    { period, figures, source: "", receivedOn: "" },
  ];
  return changedFigures(quarter, before, after).length > 0;
}
