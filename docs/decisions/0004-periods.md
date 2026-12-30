# 4. A product sends figures per day, week, month or quarter

**Status:** accepted, 29 December 2026

## Why

Teams measure at different moments. They must be able to send what they have, while reports stay
correct and owners don't get more to approve.

## Decision

A figure belongs to one of four kinds of period. All follow the calendar in UTC.

| Period  | In an address     | Runs                                                 |
| ------- | ----------------- | ---------------------------------------------------- |
| Day     | `day/2026-10-15`  | The whole day                                        |
| Week    | `week/2026-10-12` | Monday to Sunday, named after its Monday             |
| Month   | `month/2026-10`   | The whole month                                      |
| Quarter | `quarter/FY27Q1`  | An SIL fiscal quarter; FY27Q1 starts in October 2026 |

The address says which period it is, and the body holds the figures. Sending to the same address again
replaces them, so a retry never counts anything twice.

A product may send any mix. For a longer period, we use:

1. the figure that the product sent for that period itself;
2. otherwise, for metrics that can be added up, the sum of its months or its days, but only when none
   is missing;
3. otherwise nothing, and the figure shows as missing.

Owners still approve once per quarter. Days, weeks and months follow the quarter that they end in.

## What this means

- Weeks are shown as weeks. They are never added up to a month or quarter, because a week can fall in
  two of them.
- Someone who sends days still has to send month and quarter figures for metrics that can't be added
  up, such as active users.
- A new kind of period, such as a year, is a small addition.

## Options we turned down

- **Any start and end date:** periods could overlap, and we could count the same use twice.
- **Dividing a week over two months:** gives figures that nobody measured.
- **Week numbers, such as `2026-W42`:** they differ between countries, and we couldn't see that a team
  counted other days. 1 January 2027 also falls in week 53 of 2026.
- **The first day for every period:** the same for all, but odd for a month or a quarter.
- **The period in the body:** one request could hold many periods. But the address would no longer say
  what is replaced, or where to read it back.
