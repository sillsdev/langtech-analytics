import { writeDay, writeNumber } from "@/app/format";
import type { loadReview } from "@/figures/review";
import { quarterName } from "@/periods/period";
import { Notice } from "../../notice";
import { approveAction } from "./actions";

type Review = NonNullable<Awaited<ReturnType<typeof loadReview>>>;

/** What the state of a quarter means, and the button to approve it for whoever may do that. */
export function Approval({ review, again }: { review: Review; again: boolean }) {
  const { approval, ended, isLate, reviewUntil } = review;
  const { status, changes, mayApprove } = approval;

  return (
    <>
      {again && status !== "owner approved" && (
        <Notice kind="warning" title="The quarter was not approved">
          The figures changed while you were looking, or you didn’t confirm that some are missing.
          Check them again.
        </Notice>
      )}
      {status === "corrected" && (
        <Notice kind="warning" title="Corrected after it was approved">
          {changes.length > 0
            ? `It is a draft again until it is approved again. Changed: ${changes.map(inWords).join(", ")}`
            : "New figures arrived for a part of this quarter, but the figures of the quarter are the same."}
        </Notice>
      )}
      {mayApprove && ended && (status === "draft" || status === "corrected") && (
        <section className="panel">
          <h2>Your review</h2>
          <p>
            {status === "draft" &&
              `${isLate ? "This review is late: it was due on" : "Review before the end of"} ${writeDay(reviewUntil)}. `}
            When you approve, the department can check these figures for use outside SIL.
          </p>
          <ApproveForm review={review} />
        </section>
      )}
    </>
  );
}

function ApproveForm({ review: { product, period, missing, approval } }: { review: Review }) {
  const quarter = quarterName(period);
  return (
    <form action={approveAction} className="approve">
      <input type="hidden" name="product" value={product.slug} />
      <input type="hidden" name="quarter" value={quarter} />
      <input type="hidden" name="upTo" value={approval.newestId} />
      {missing.length > 0 && (
        <label>
          <input type="checkbox" name="acceptsMissing" required /> I know that {missing.length}{" "}
          required {missing.length === 1 ? "figure is" : "figures are"} missing
        </label>
      )}
      <button className="primary">Approve {quarter}</button>
    </form>
  );
}

const inWords = ({ name, before, after }: Review["approval"]["changes"][number]) =>
  `${name} ${written(before)} → ${written(after)}`;

const written = (value: number | undefined) =>
  value === undefined ? "missing" : writeNumber(value);
