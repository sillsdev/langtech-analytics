import type { Pool, PoolClient } from "pg";
import { transaction } from "@/database/database";
import { moveQuarter, quarterOf, type Period } from "@/periods/period";
import type { Sender } from "@/products/access";
import { approvalStates } from "./approval";
import { sameFigures, unknownMetric, type Figures, type Metric } from "./figures";
import { changedFigures } from "./quarter";
import { currentFigures, figuresBetween, keepMetrics, listMetrics } from "./storage";

/**
 * Final: the figures would change a quarter that the department approved. A problem: the product has no
 * such metric.
 */
export type Stored = "stored" | "token withdrawn" | "final" | { problem: string };

/**
 * Stores what a product sent for a period. This replaces the figures that counted, or with "add" only
 * those of the metrics that it sent. Earlier figures are kept, but no longer count. Unless the answer is
 * "stored", nothing changed.
 */
export async function storeFigures(
  database: Pool,
  { productId, tokenId }: Sender,
  period: Period,
  sent: Figures,
  way: "replace" | "add" = "replace",
): Promise<Stored> {
  return transaction(database, async (client) => {
    await keepMetrics(client);
    // One at a time per product, or two equal requests at the same moment would both be stored, and
    // figures could arrive while someone approves the quarter.
    await client.query("select from products where id = $1 for update", [productId]);

    // A request can take a while to arrive, and its token may be withdrawn in that time.
    const { rowCount } = await client.query(
      "select from product_tokens where id = $1 and withdrawn_at is null for share",
      [tokenId],
    );
    if (rowCount === 0) return "token withdrawn";

    const metrics = await listMetrics(client, [productId]);
    const problem = unknownMetric(sent, metrics);
    if (problem !== undefined) return { problem };

    const current = await currentFigures(client, productId, period);
    const figures = way === "add" ? { ...current, ...sent } : sent;
    if (current && sameFigures(current, figures)) return "stored";
    if (await changesFinalQuarter(client, metrics, productId, period, figures)) return "final";

    await client.query(
      `with submission as (
        insert into submissions (product_id, period_kind, period_first_day, token_id)
        values ($1, $2, $3, $4)
        returning id
      )
      insert into figures (submission_id, metric, value)
      select submission.id, figure.key, figure.value::bigint
      from submission, json_each_text($5) as figure`,
      [productId, period.kind, period.firstDay, tokenId, JSON.stringify(figures)],
    );
    return "stored";
  });
}

async function changesFinalQuarter(
  client: PoolClient,
  metrics: Metric[],
  productId: number,
  period: Period,
  figures: Figures,
): Promise<boolean> {
  const quarter = quarterOf(new Date(period.firstDay));
  const state = (await approvalStates(client, [productId], quarter)).get(productId);
  if (state?.status !== "department approved") return false;

  const until = moveQuarter(quarter, 1);
  const before = (await figuresBetween(client, [productId], quarter, until)).get(productId) ?? [];
  // The last one for a period counts, so this replaces what was sent for it before.
  const after = [...before, { period, figures, source: "", receivedOn: "" }];
  return changedFigures(metrics, quarter, before, after).length > 0;
}
