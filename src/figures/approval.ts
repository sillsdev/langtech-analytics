import type { Pool, PoolClient } from "pg";
import { dayAfter, hasEnded, moveQuarter, type Period } from "@/periods/period";

const daysToReview = 21;

/** The last day on which an owner can review a quarter in time. */
export const reviewUntil = (quarter: Period) =>
  dayAfter(moveQuarter(quarter, 1).firstDay, daysToReview - 1);

export const isLate = (quarter: Period, status: Status, now: Date) =>
  // Someone did approve a corrected quarter, and the correction can arrive long after this date.
  (status === "draft" || status === "nothing received") &&
  hasEnded({ kind: "day", firstDay: reviewUntil(quarter) }, now);

/** How far a quarter is, for the people who review it. */
export type Status = ApprovalState["status"] | "nothing received";

export interface ApprovalState {
  /** Corrected: it was approved, but newer figures arrived since. */
  status: "draft" | "owner approved" | "department approved" | "corrected";
  /** The newest submission for the quarter. */
  newestId: number;
  /** The newest submission that an owner ever approved. */
  approvedId: number | null;
}

/**
 * How far the approval is of each quarter for which something was sent, by product and by the first day
 * of the quarter. A period belongs to the quarter in which it ends, which only matters for weeks.
 */
export async function approvalStates(
  database: Pool | PoolClient,
  productIds: number[],
): Promise<Map<number, Map<string, ApprovalState>>> {
  const { rows } = await database.query<ApprovalState & { productId: number; quarter: string }>(
    `with quarters as (
      select
        product_id,
        date_trunc('quarter',
          period_first_day::timestamp + case period_kind when 'week' then interval '6 days' else '0' end
        )::date::text as quarter,
        max(id) as newest_id,
        max(submission_id) filter (where level = 'owner') as by_owner,
        max(submission_id) filter (where level = 'department') as by_department
      from submissions
      left join approvals on submission_id = id
      where product_id = any($1)
      group by product_id, quarter
    )
    select
      product_id as "productId", quarter, newest_id as "newestId", by_owner as "approvedId",
      case
        when by_owner is null then 'draft'
        when by_owner < newest_id then 'corrected'
        when by_department = newest_id then 'department approved'
        else 'owner approved'
      end as status
    from quarters`,
    [productIds],
  );
  const states = new Map<number, Map<string, ApprovalState>>();
  for (const { productId, quarter, ...state } of rows) {
    const ofProduct = states.get(productId) ?? new Map<string, ApprovalState>();
    states.set(productId, ofProduct.set(quarter, state));
  }
  return states;
}
