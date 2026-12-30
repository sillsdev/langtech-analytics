import type { Pool } from "pg";
import { transaction } from "@/database/database";
import { writeLog } from "@/people/log";
import { mayApproveAsOwner, type Role } from "@/people/permissions";
import { quarterName } from "@/periods/period";
import { approvalStates } from "./approval";
import { loadReview } from "./review";

interface Approval {
  /** Who approves, for the log. */
  by: string;
  roles: Role[];
  /** The product and the quarter as they were typed in the address. */
  product: string;
  quarter: string;
  now: Date;
  /** The newest submission that this person saw. */
  upTo: number;
  /** Whether this person knows that required figures are missing. */
  acceptsMissing: boolean;
}

type Outcome = "approved" | "refused" | "figures missing" | "figures changed";

/** Says that the figures of a product in a quarter are ready for the department to check. */
export async function approveAsOwner(database: Pool, approval: Approval): Promise<Outcome> {
  const { by, roles, upTo, acceptsMissing } = approval;
  const review = await loadReview(database, approval);
  if (!review || !mayApproveAsOwner(roles, review.product.id)) return "refused";
  const { product, period, missing } = review;
  if (!review.ended || review.approval.status === "nothing received") return "refused";
  if (missing.length > 0 && !acceptsMissing) return "figures missing";

  return transaction(database, async (client) => {
    // New figures wait for this, so that nobody approves something that they didn't see.
    await client.query("select from products where id = $1 for update", [product.id]);
    const state = (await approvalStates(client, [product.id]))
      .get(product.id)
      ?.get(period.firstDay);
    if (state?.newestId !== upTo) return "figures changed";
    if (state.status === "owner approved") return "approved";

    await client.query(
      `insert into approvals (product_id, quarter_first_day, up_to_submission_id)
      values ($1, $2, $3)`,
      [product.id, period.firstDay, upTo],
    );
    const name = `${quarterName(period)} of ${product.name} (${product.slug})`;
    await writeLog(client, by, `gave the owner approval for ${name}${withMissing(missing.length)}`);
    return "approved";
  });
}

const withMissing = (count: number) =>
  count === 0 ? "" : `, with ${String(count)} required figure${count === 1 ? "" : "s"} missing`;
