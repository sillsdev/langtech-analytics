# 3. We use Next.js

**Status:** proposed, 29 December 2026

## Why

The system is an API and a small number of pages behind a sign-in. A small team maintains it.

## Decision

Next.js with TypeScript: one project for the pages and the API. Pages are made on the server, so data
that a person may not see never reaches the browser.

## What this means

- Many developers know it, and Vercel makes it.
- It has regular security updates that we must install soon after they come out.
- Rules live in plain functions outside Next.js, so they can be tested alone and moved.

## Options we turned down

- **Hono:** smaller, and good for an API alone. We would build more ourselves for the pages.
- **A separate API and website:** two things to run, for one small system.
