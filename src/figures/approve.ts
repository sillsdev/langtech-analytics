import type { Pool, PoolClient } from "pg";
import { transaction } from "@/database/database";
import { writeLog } from "@/people/log";
import { rolesOf } from "@/people/people";
import {
  mayApproveAsDepartment,
  mayApproveAsOwner,
  mayReopen,
  type Role,
} from "@/people/permissions";
import { moveQuarter, quarterName } from "@/periods/period";
import { approvalStates, changesBetween, type ApprovalState } from "./approval";
import { loadReview, type Review } from "./review";

interface Decision {
  /** The email address of who decides. */
  by: string;
  /** The roles that this person had when they asked. They are checked again just before storing. */
  roles: Role[];
  /** The product and the quarter as they were typed in the address. */
  product: string;
  quarter: string;
  now: Date;
}

interface Approval extends Decision {
  /** The newest submission that this person saw. */
  upTo: number;
}

/** Figures changed: the figures or their approval are no longer what this person saw. */
export type Outcome = "approved" | "refused" | "figures missing" | "figures changed";

/** Not final: it no longer has the approval by the department that this person saw. */
export type ReopenOutcome = "reopened" | "refused" | "reason refused" | "not final";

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
  review: Review,
  { by, upTo }: Approval,
): Promise<Outcome> {
  const { product, period, missing } = review;
  const mayApprove = (roles: Role[]) =>
    level === "owner" ? mayApproveAsOwner(roles, product.id) : mayApproveAsDepartment(roles);
  return decide(database, review, by, mayApprove, async (client, state) => {
    const wasSeen = state && Number.isInteger(upTo) && upTo > 0 && upTo <= state.newestId;
    if (!wasSeen) return "figures changed";
    const changes = await changesBetween(client, product.id, period, upTo, state.newestId);
    if (changes.length > 0) return "figures changed";
    if (state.status === "department approved" || state.status === `${level} approved`) {
      return "approved";
    }
    // From an old page: someone reopened the quarter, or its figures changed.
    if (level === "department" && state.status !== "owner approved") return "figures changed";

    await client.query("insert into approvals (submission_id, level) values ($1, $2)", [
      state.newestId,
      level,
    ]);
    const action = `gave the ${level} approval for ${nameOf(review)}${withMissing(missing.length)}`;
    await writeLog(client, by, action);
    return "approved";
  });
}

/**
 * Lets the figures of a final quarter change again. Both approvals end, also when no new figures arrive.
 * The log keeps who gave them.
 */
export async function reopen(
  database: Pool,
  request: Decision & {
    /** Why, for the log. */
    reason: string;
    /** Which approval by the department this person saw. */
    finalSince: string;
  },
): Promise<ReopenOutcome> {
  const review = await loadReview(database, request);
  if (!review?.approval.mayReopen) return "refused";
  const reason = request.reason.trim();
  if (!isReason(reason)) return "reason refused";

  const { product, period } = review;
  return decide(database, review, request.by, mayReopen, async (client, state) => {
    // Someone else can have reopened it, and it can even be approved again since.
    if (!state?.finalSince || state.finalSince !== request.finalSince) return "not final";

    await client.query(
      `delete from approvals using submissions
      where submission_id = id and product_id = $1
        and period_first_day >= $2 and period_first_day < $3`,
      [product.id, period.firstDay, moveQuarter(period, 1).firstDay],
    );
    await writeLog(client, request.by, `reopened ${nameOf(review)}: ${reason}`);
    return "reopened";
  });
}

/**
 * Something that people can see, on one line and in one direction, so that nobody can make the log look
 * different from what it says.
 */
const isReason = (text: string) =>
  /^[^\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]{1,500}$/u.test(text) &&
  /[^\s\p{Default_Ignorable_Code_Point}]/u.test(text);

/** Decides about a quarter while nothing else can change it, when this person may do so at that moment. */
function decide<Result>(
  database: Pool,
  { product, period }: Review,
  by: string,
  mayDecide: (roles: Role[]) => boolean,
  decision: (client: PoolClient, state: ApprovalState | undefined) => Promise<Result>,
): Promise<Result | "refused"> {
  return transaction(database, async (client) => {
    // New figures and other decisions wait for this, so that nobody decides about something that they
    // didn't see.
    await client.query("select from products where id = $1 for update", [product.id]);

    // The roles again, because someone can lose theirs while this waits.
    if (!mayDecide(await rolesOf(client, by))) return "refused";
    return decision(client, (await approvalStates(client, [product.id], period)).get(product.id));
  });
}

const nameOf = ({ product, period }: Review) =>
  `${quarterName(period)} of ${product.name} (${product.slug})`;

const withMissing = (count: number) =>
  count === 0 ? "" : `, with ${String(count)} required figure${count === 1 ? "" : "s"} missing`;
