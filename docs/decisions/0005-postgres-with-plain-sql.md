# 5. We use Postgres, with plain SQL

**Status:** accepted, 29 December 2026

## Why

Figures belong to products and periods, and must never be half stored. That asks for a relational
database. We have few queries, and want few packages to learn and keep up to date.

## Decision

- **Postgres** as the database.
- **Plain SQL** for queries, sent with `pg`, the usual Postgres driver for Node.js.
- **Numbered SQL files** in `migrations/` for changes to the tables. `pnpm db:migrate` runs the new
  ones.
- **A real Postgres in tests**, because the tests are what shows that queries and tables match.

## What this means

- Every query has a test.
- A query is fixed text, and its values travel apart from it. Linting refuses anything else.
- A file in `migrations/` never changes after it is merged. A new file corrects it.
- The tests need Docker, or another Postgres at the address in `compose.yaml`.

## Options we turned down

- **Drizzle and Kysely:** close to SQL, and TypeScript checks the queries against the tables. That is
  worth a package when there are many queries. Drizzle was also about to bring out a version 1.0 that
  asks for changes.
- **Prisma:** does more for us, but has a language of its own for the tables and an extra step that
  generates code.
- **Postgres in memory for tests (PGlite):** needs no Docker, but it uses another driver than the live
  site and can't handle requests at the same moment.
