# 8. A quarter is final once the department approved it

**Status:** accepted, 31 December 2026

This replaces the part of [record 6](0006-two-approvals.md) and
[record 7](0007-approve-quarter-figures.md) that lets a correction end the approval of the
department. When only the owner approved, a correction still makes the quarter a draft.

## Why

People use the figures that the department approved. A mistake in a product, or a token in the wrong
hands, must not change them or make them disappear.

## Decision

- The API refuses figures that would change a figure of a final quarter, with 409. It stores nothing.
  `changedFigures` decides this, the same rule as for approvals.
- An approver can reopen a final quarter, and has to give a reason. Both approvals are deleted, so the
  quarter is a draft and needs both again, also when no figure changes.
- The log keeps who approved, who reopened and why, for 12 months like everything in it. The reason is
  shown nowhere else.

## What this means

- A product can still send days, weeks and months that change no figure of the quarter, and can always
  repeat what it sent before.
- A team that finds a mistake has to ask an approver before it can send the right figures. The same goes
  for a figure that was missing when the department approved, so the page says that before they do.
- Reopening takes the figures away that were public, until both approvals are given again.
- A reopened quarter is a draft like any other, so it can also be late.

## Options we turned down

- **Accept the figures and wait for approval:** the public figures would disappear because of one
  request, and nobody decided that.
- **Keep the new figures apart until someone accepts them:** a second set of figures to store and review.
- **Keep the approvals, with a mark that they ended:** every query would have to leave them out, and the
  log has the history already.
- **Let the owner reopen too:** the figures may be public, and that is up to the department.
