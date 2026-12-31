import type { Pool, PoolClient } from "pg";
import { dayAfter, hasEnded, moveQuarter, type Period } from "@/periods/period";
import { changedFigures } from "./quarter";
import { figuresBetween, listMetrics } from "./storage";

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
  /** Corrected: it was approved, but its figures are no longer the approved ones. */
  status: "draft" | "owner approved" | "department approved" | "corrected";
  /** The newest submission for the quarter. */
  newestId: number;
  /** When the department approved a quarter that is final. Tells one approval from a later one. */
  finalSince?: string | undefined;
  /** The figures of a corrected quarter that are no longer the ones that were approved. */
  changes: ReturnType<typeof changedFigures>;
}

/**
 * How far the approval of a quarter is, for each of these products that sent something for it. Weeks
 * don't count, because no figure of a quarter comes from a week.
 */
export async function approvalStates(
  database: Pool | PoolClient,
  productIds: number[],
  quarter: Period,
): Promise<Map<number, ApprovalState>> {
  const { rows } = await database.query<{
    productId: number;
    newestId: number;
    byOwner: number | null;
    byDepartment: number | null;
    departmentAt: Date | null;
  }>(
    `select
      product_id as "productId",
      max(id) as "newestId",
      max(submission_id) filter (where level = 'owner') as "byOwner",
      max(submission_id) filter (where level = 'department') as "byDepartment",
      max(approved_at) filter (where level = 'department') as "departmentAt"
    from submissions
    left join approvals on submission_id = id
    where product_id = any($1) and period_kind <> 'week'
      and period_first_day >= $2 and period_first_day < $3
    group by product_id`,
    [productIds, quarter.firstDay, moveQuarter(quarter, 1).firstDay],
  );
  const states = new Map<number, ApprovalState>();
  for (const { productId, newestId, byOwner, byDepartment, departmentAt } of rows) {
    if (byOwner === null) {
      states.set(productId, { status: "draft", newestId, changes: [] });
      continue;
    }
    const changes = await changesBetween(database, productId, quarter, byOwner, newestId);
    // An earlier approval by the department was for figures that the owner has replaced since.
    const byBoth = byDepartment !== null && byDepartment >= byOwner;
    const approved = byBoth ? "department approved" : "owner approved";
    const status = changes.length > 0 ? "corrected" : approved;
    states.set(productId, {
      status,
      newestId,
      changes,
      finalSince: status === "department approved" ? departmentAt?.toISOString() : undefined,
    });
  }
  return states;
}

/** The figures of a quarter that changed after one submission, up to and including a later one. */
export async function changesBetween(
  database: Pool | PoolClient,
  productId: number,
  quarter: Period,
  earlier: number,
  later: number,
) {
  if (earlier === later) return [];
  const figuresAt = async (submission: number) =>
    (await figuresBetween(database, [productId], quarter, moveQuarter(quarter, 1), submission)).get(
      productId,
    ) ?? [];
  const metrics = await listMetrics(database, [productId]);
  return changedFigures(metrics, quarter, await figuresAt(earlier), await figuresAt(later));
}
