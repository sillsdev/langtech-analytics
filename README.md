# LangTech Analytics

Collects usage totals from SIL Language Technology products, lets product owners review and approve
them, and shows them in dashboards. It replaces a spreadsheet that teams fill in by hand.

The project is at the start: products can send their figures, and their owner and the
department can approve them. The people who review the figures of a product can also see how it develops
on a dashboard. More dashboards come later.

## Run it

You need [Node.js 26](https://nodejs.org), [pnpm](https://pnpm.io/installation),
[Gitleaks](https://github.com/gitleaks/gitleaks#installing) and
[Docker](https://docs.docker.com/get-started/get-docker/), which runs the Postgres database.

```bash
pnpm install
cp .env.example .env
docker compose up --detach --wait
pnpm db:migrate
pnpm example-data
pnpm dev
```

Open http://localhost:3000 and choose which of the made-up people you want to be. That is only
possible with `pnpm dev`; nobody can sign in to the built site yet.

`pnpm example-data` adds made-up products. If you have the SQL file with real figures, put it at
`private/example-data.sql`, which Git ignores, and the command loads that instead. Add `--replace` to
empty your database first.

`pnpm people` shows how to make the first administrator, who can add products and make tokens for them on
the page Products.

`pnpm check` runs formatting, linting, types, tests and the build. A pull request must pass it, and
is also scanned for secrets, weak packages and unsafe code. The tests make their own databases in
the Postgres from Docker, and remove them again.

## Find your way

| Where                                | What                                                      |
| ------------------------------------ | --------------------------------------------------------- |
| `src/app/`                           | Pages and endpoints                                       |
| `src/figures/`                       | Sending, storing, reading and approving figures           |
| `src/periods/`                       | The rules for days, weeks, months and quarters            |
| `src/products/`                      | Products, their tokens and which metrics they send        |
| `src/people/`                        | People, their roles, signing in and what each role may do |
| `src/database/`                      | The connection to the database, and running migrations    |
| `migrations/`                        | The SQL that makes the tables                             |
| `src/api/`                           | What all endpoints share                                  |
| [`openapi.json`](openapi.json)       | The exact description of the API, for tools like Postman  |
| `src/security/`                      | Security headers                                          |
| `tests/`                             | Tests that run against the built site                     |
| [`SECURITY.md`](SECURITY.md)         | How we protect the system, and how to report a problem    |
| [`docs/decisions/`](docs/decisions/) | Why the system is built this way                          |
| [`AGENTS.md`](AGENTS.md)             | How we work, for people and AI tools                      |

The requirements, the API specification and the threat model are kept outside the repository. Ask a
maintainer if you need them.

## Licence

[MIT](LICENSE)
