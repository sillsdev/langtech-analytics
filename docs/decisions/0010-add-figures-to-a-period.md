# 10. A product can add figures to a period

**Status:** accepted, 31 December 2026

This adds to [record 4](0004-periods.md), which says that sending to the same address again replaces the
figures. That is still true for a PUT.

## Why

A PUT replaces all figures of a period. That makes a retry safe, and a figure that was sent by mistake
can be removed by leaving it out. But a team that starts with a new metric had to send all its other
figures of past periods again, and two systems of one team replaced each other's figures.

## Decision

A PATCH on the same address changes only the metrics that it sends, and keeps the others. The PUT stays as
it is, and all other rules are the same for both.

## What this means

- Two systems can send figures for the same period, also at the same moment.
- A PATCH is stored as a new, complete set of figures, so everything that reads figures works as before.
  The day on which figures were received, and the token that sent them, are those of the last change, for
  the whole set.
- Only a PUT can remove a figure.

## Options we turned down

- **Let the PUT keep what it doesn't mention:** then nothing could remove a figure, and nobody could see
  from a request what counts after it.
- **Read, change and send everything:** possible before, but two systems that do this at the same moment
  lose a figure.
- **An address for each metric:** many requests for one period, with a new status and a new set of figures
  after each.
- **`null` removes a figure:** easy to send by accident when a system has no value.
