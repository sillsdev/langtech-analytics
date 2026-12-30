# 2. We run on Vercel, behind Cloudflare

**Status:** accepted, 29 December 2026

## Why

Our applications have Cloudflare in front of them. A small team maintains this system, so we want
little to set up and run ourselves.

## Decision

A Vercel project with a Postgres database from the Vercel Marketplace. We use standard Postgres, and
no Vercel-only feature where a common one exists, so that we can move.

## What this means

- The database runs at another company, and is managed through Vercel.
- Vercel advises against a proxy in front of it. We accept that.
- The live site only accepts traffic that comes through Cloudflare.

## Options we turned down

- **Cloudflare Workers:** simple, but doesn't fit our Cloudflare setup.
- **Supabase alone:** made for APIs, not for web pages, and hard to put behind Cloudflare.
- **AWS:** more to set up and maintain.
