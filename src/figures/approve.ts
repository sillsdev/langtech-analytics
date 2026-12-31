import type { Pool } from "pg";
import { transaction } from "@/database/database";
import { writeLog } from "@/people/log";
import { rolesOf } from "@/people/people";
import { mayApproveAsDepartment, mayApproveAsOwner, type Role } from "@/people/permissions";
import { quarterName } from "@/periods/period";
import { approvalStates, changesBetween } from "./approval";
import { loadReview, type Review } from "./review";

interface Approval {
  /** The email address of who approves. */
  by: string;
  /** The roles that this person had when they asked. They are checked again just before storing. */
  roles: Role[];
  /** The product and the quarter as they were typed in the address. */
  product: string;
  quarter: string;
  now: Date;
  /** The newest submission that this person saw. */
  upTo: number;
}

export type Outcome = "approved" | "refused" | "figures missing" | "figures changed";

/** Says that the figures of a product in a quarter are ready for the department to check. */
export async function approveAsOwner(
  database: Pool,
  approval: Approval & {
    /** Whether this person knows that required figures are missing. */
    acceptsMissing: boolean;
  },
): Promise<Outcome> {
  const review = await loadReview(database, approval);
  if (!review?.approval.mayApproveAsOwner) return "refused";
  if (!review.ended || review.approval.status === "nothing received") return "refused";
  if (review.missing.length > 0 && !approval.acceptsMissing) return "figures missing";
  return approve(database, "owner", review, approval);
}

/** Allows the figures of a product in a quarter to be shown outside SIL. Only after the owner. */
export async function approveAsDepartment(database: Pool, approval: Approval): Promise<Outcome> {
  const review = await loadReview(database, approval);
  if (!review?.approval.mayApproveAsDepartment) return "refused";
  return approve(database, "department", review, approval);
}

function approve(
  database: Pool,
  level: "owner" | "department",
  { product, period, missing }: Review,
  { by, upTo }: Approval,
): Promise<Outcome> {
  return transaction(database, async (client) => {
    // New figures wait for this, so that nobody approves something that they didn't see.
    await client.query("select from products where id = $1 for update", [product.id]);

    // Again, because someone can lose their role while this waits.
    const roles = await rolesOf(client, by);
    const mayApprove =
      level === "owner" ? mayApproveAsOwner(roles, product.id) : mayApproveAsDepartment(roles);
    if (!mayApprove) return "refused";

    const state = (await approvalStates(client, [product.id], period)).get(product.id);
    const wasSeen = state && Number.isInteger(upTo) && upTo > 0 && upTo <= state.newestId;
    if (!wasSeen) return "figures changed";
    const changes = await changesBetween(client, product.id, period, upTo, state.newestId);
    if (changes.length > 0) return "figures changed";
    if (state.status === "department approved" || state.status === `${level} approved`) {
      return "approved";
    }
    if (level === "department" && state.status !== "owner approved") return "refused";

    await client.query("insert into approvals (submission_id, level) values ($1, $2)", [
      state.newestId,
      level,
    ]);
    const name = `${quarterName(period)} of ${product.name} (${product.slug})`;
    await writeLog(
      client,
      by,
      `gave the ${level} approval for ${name}${withMissing(missing.length)}`,
    );
    return "approved";
  });
}

const withMissing = (count: number) =>
  count === 0 ? "" : `, with ${String(count)} required figure${count === 1 ? "" : "s"} missing`;
