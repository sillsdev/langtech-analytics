# 7. Only the figures of a quarter are approved

**Status:** accepted, 31 December 2026

This replaces the part of [record 6](0006-two-approvals.md) about what an approval covers, and when it
ends. There are still two approvals, first by the owner and then by the department. It also replaces the
line in [record 4](0004-periods.md) that days, weeks and months follow the quarter that they end in.

## Why

People approve what they see, and the review page shows the figures of a quarter. An approval also
covered days, weeks and months that the page doesn't show, and ended when any of those changed.

## Decision

An approval covers the figures of the quarter: those that were sent for it, those that we add up from
months or days, and the average of monthly active users.

It counts for as long as those figures are the same. When one has another value, is new, or is gone, the
quarter is a draft again. One function, `changedFigures`, decides this.

## What this means

- A week never ends an approval. A month or a day only does when a figure of the quarter changes.
- Someone can still approve when something arrived after they opened the page, as long as the figures of
  the quarter are the same.
- When a correction is undone before anyone approved it, the approval counts again. Months arrive one by
  one, so a total can be different for a moment and then the same.
- Marking a metric as not applicable never changes what was approved. When a product sends such a metric
  anyway, its figure is shown and approved like the others, with a mark.
- Days, weeks and months have no status in the API, and may only be shown to people with a role. This
  changes `/v1`, which is only possible because no team uses it yet.

## Options we turned down

- **Approve days, weeks and months too:** people would approve figures that they don't see, or get much
  more to check.
- **End an approval at every change of a month or day:** people would have to approve the same figures
  again.
- **Store the approved figures with the approval:** a second copy, while we already keep every figure
  that was ever sent.
