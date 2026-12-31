import { writeDay, writeNumber } from "@/app/format";
import type { Review } from "@/figures/review";
import { quarterName } from "@/periods/period";
import { Notice } from "../../notice";
import { approveAsDepartmentAction, approveAsOwnerAction, reopenAction } from "./actions";

interface Props {
  review: Review;
  /** What did not happen just now, as the address says it. */
  again: string | string[] | undefined;
}

/** What the state of a quarter means, and the next step for whoever may take it. */
export function Approval({ review, again }: Props) {
  const { approval, ended, isLate, missing, reviewUntil } = review;
  const { status, changes, mayApproveAsOwner, mayApproveAsDepartment, mayReopen } = approval;
  const ownerIsNext = mayApproveAsOwner && ended && (status === "draft" || status === "corrected");
  const departmentIsNext = mayApproveAsDepartment && status === "owner approved";
  const isFinal = status === "department approved";

  return (
    <>
      {again === "approve" && (ownerIsNext || departmentIsNext) && (
        <Notice kind="warning" title="The quarter was not approved">
          Something changed while you were looking. Check the figures again.
        </Notice>
      )}
      {again === "reopen" && mayReopen && (
        <Notice kind="warning" title="The quarter was already reopened">
          This happened after you opened the page, so you changed nothing.
        </Notice>
      )}
      {isFinal && (
        <Notice kind="good" title="This quarter is final">
          The department approved it, so a product can’t change or add figures any more, unless an
          approver reopens it.
        </Notice>
      )}
      {status === "corrected" && (
        <Notice kind="warning" title="Corrected after it was approved">
          It is a draft again until it is approved again. Changed: {changes.map(inWords).join(", ")}
        </Notice>
      )}
      {ownerIsNext && (
        <section className="panel">
          <h2>Your review</h2>
          <p>
            {status === "draft" &&
              `${isLate ? "This review is late: it was due on" : "Review before the end of"} ${writeDay(reviewUntil)}. `}
            You approve the quarter figures in this table. The department can then check them for
            use outside SIL.
            {missing.length > 0 &&
              " Missing figures can still be sent until the department approves, but the quarter then needs your approval again."}
          </p>
          <form action={approveAsOwnerAction} className="approve">
            <Seen review={review} />
            {missing.length > 0 && (
              <label>
                <input type="checkbox" name="acceptsMissing" required /> I know that{" "}
                {missing.length} required {missing.length === 1 ? "figure is" : "figures are"}{" "}
                missing
              </label>
            )}
            <button className="primary">Approve as owner</button>
          </form>
        </section>
      )}
      {departmentIsNext && (
        <section className="panel">
          <h2>Review for the department</h2>
          <p>
            You approve the quarter figures in this table. They may then be shown to anyone, also
            outside SIL.
          </p>
          <p>
            The quarter is then final: a product can’t change or add figures, unless an approver
            reopens it.
            {missing.length > 0 && (
              <strong>
                {" "}
                This also goes for the {missing.length} required{" "}
                {missing.length === 1 ? "figure that is" : "figures that are"} still missing.
              </strong>
            )}
          </p>
          <form action={approveAsDepartmentAction} className="approve">
            <Seen review={review} />
            <button className="primary">Approve for outside SIL</button>
          </form>
        </section>
      )}
      {isFinal && mayReopen && (
        <section className="panel">
          <h2>Reopen</h2>
          <p>
            Only when a figure is wrong. The figures disappear outside SIL, until the owner and the
            department approve them again.
          </p>
          {again === "reason" && (
            <p className="missing">Write a reason of 1 to 500 characters, on one line.</p>
          )}
          <form action={reopenAction} className="approve">
            <Quarter review={review} />
            <input type="hidden" name="finalSince" value={approval.finalSince} />
            <label className="field">
              Reason
              <input name="reason" required maxLength={500} aria-describedby="reason-hint" />
            </label>
            <p id="reason-hint" className="quiet">
              Don’t write names or other personal data.
            </p>
            <button>Reopen</button>
          </form>
        </section>
      )}
    </>
  );
}

/** What this person sees now, so that they can't approve other figures. */
const Seen = ({ review }: { review: Review }) => (
  <>
    <Quarter review={review} />
    <input type="hidden" name="upTo" value={review.approval.newestId} />
  </>
);

const Quarter = ({ review: { product, period } }: { review: Review }) => (
  <>
    <input type="hidden" name="product" value={product.slug} />
    <input type="hidden" name="quarter" value={quarterName(period)} />
  </>
);

const inWords = ({ name, before, after }: Review["approval"]["changes"][number]) =>
  `${name} ${written(before)} → ${written(after)}`;

const written = (value: number | undefined) =>
  value === undefined ? "missing" : writeNumber(value);
