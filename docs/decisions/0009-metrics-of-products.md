# 9. Administrators add metrics, for all products or for one

**Status:** accepted, 31 December 2026

## Why

Ten metrics fit every product, but not everything that a team wants to show, such as the books that
people published. Every new metric needed a developer and a new version of the site.

## Decision

- All metrics are in one table, the first ten included. An administrator adds one on a page, for all
  products or for one product, and this choice stays.
- Two products can use the same name for a metric of their own. Those have nothing to do with each
  other. A name that all products use is never also the name of a metric of one product.
- Once figures came in, the name in the API and whether months add up stay as they are.
- A new metric is desired until someone makes it required, and is never missing in a quarter that
  ended before it was added.
- Nobody can delete a metric. A product that doesn't need it marks it as not applicable.

## What this means

- `openapi.json` describes the first ten and says that a product can have more. Those ten can't change
  on the page, or the two would say something else.
- Pages that put products next to each other only use the metrics for all products.
- The answer for a metric of another product is the same as for one that doesn't exist, so a product
  doesn't find out what others count.
- Figures point to a metric by its name in the API, as before, and a lock keeps that name the same while
  figures arrive.

## Options we turned down

- **Metrics that a few products share:** someone has to decide what they mean and who belongs to them.
  A metric for all products does this too, because the others can mark it as not applicable.
- **A list in the code:** simple, but it needs a developer for every metric.
- **Accept any name that a product sends:** a typing mistake would become a new metric, and personal data
  could get in through the name.
- **The same name always means the same:** teams would have to agree on names before they can start.
