# 1. We store totals per period

**Status:** accepted, 1 December 2026

## Why

We need to know how much our products are used, not what each person does. Totals are enough for the
reports we make, need little storage, and hold no data about users.

## Decision

Products count their own usage and send totals per period. We store no live or per-user events.
[Decision 4](0004-periods.md) says which periods there are.

## What this means

- We can't link one person across products, or answer a new question about past use.
- Counts of different things, such as active users, can't be added up over periods. Products send a
  separate figure for each longer period that needs one.
- Changing this later means major changes, or building the system again.

## Options we turned down

- **Our own event platform:** much more to build and run, and personal data to protect.
- **One event tool for all products:** every product would have to change its code first. A team can
  still use one, such as PostHog, and send us its totals.
