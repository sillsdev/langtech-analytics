import type { Pool } from "pg";
import { transaction } from "@/database/database";
import { writeLog } from "@/people/log";
import { mayApproveAsDepartment, mayApproveAsOwner, type Role } from "@/people/permissions";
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
}

type Outcome = "approved" | "refused" | "figures missing" | "figures changed";

/** Says that the figures of a product in a quarter are ready for the department to check. */
export async function approveAsOwner(
  database: Pool,
  approval: Approval & {
    /** Whether this person knows that required figures are missing. */
    acceptsMissing: boolean;
  },
): Promise<Outcome> {
  const review = await loadReview(database, approval);
  if (!review || !mayApproveAsOwner(approval.roles, review.product.id)) return "refused";
  if (!review.ended || review.approval.status === "nothing received") return "refused";
  const { length } = review.missing;
  if (length > 0 && !approval.acceptsMissing) return "figures missing";
  const missing = `, with ${String(length)} required figure${length === 1 ? "" : "s"} missing`;
  return approve(database, "owner", review, approval, length > 0 ? missing : "");
}

/** Allows the figures of a product in a quarter to be shown outside SIL. Only after the owner. */
export async function approveAsDepartment(database: Pool, approval: Approval): Promise<Outcome> {
  const review = await loadReview(database, approval);
  if (!review || !mayApproveAsDepartment(approval.roles)) return "refused";
  return approve(database, "department", review, approval);
}

function approve(
  database: Pool,
  level: "owner" | "department",
  { product, period }: NonNullable<Awaited<ReturnType<typeof loadReview>>>,
  { by, upTo }: Approval,
  remark = "",
): Promise<Outcome> {
  return transaction(database, async (client) => {
    // New figures wait for this, so that nobody approves something that they didn't see.
    await client.query("select from products where id = $1 for update", [product.id]);
    const state = (await approvalStates(client, [product.id]))
      .get(product.id)
      ?.get(period.firstDay);
    if (state?.newestId !== upTo) return "figures changed";
    if (state.status === "department approved") return "approved";
    const hasOwner = state.status === "owner approved";
    if (level === "owner" && hasOwner) return "approved";
    if (level === "department" && !hasOwner) return "refused";

    await client.query(
      `insert into approvals (product_id, quarter_first_day, up_to_submission_id, level)
      values ($1, $2, $3, $4)`,
      [product.id, period.firstDay, upTo, level],
    );
    const name = `${quarterName(period)} of ${product.name} (${product.slug})`;
    await writeLog(client, by, `gave the ${level} approval for ${name}${remark}`);
    return "approved";
  });
}
