# LangTech Analytics

Collects usage totals from SIL Language Technology products, lets product owners review and approve
them, and shows them in dashboards. It replaces a spreadsheet that teams fill in by hand.

The project is at the start: the setup is here, and the API comes next.

## Run it

You need [Node.js 26](https://nodejs.org), [pnpm](https://pnpm.io/installation) and
[Gitleaks](https://github.com/gitleaks/gitleaks#installing).

```bash
pnpm install
pnpm dev
```

`pnpm check` runs formatting, linting, types, tests and the build. A pull request must pass it, and
is also scanned for secrets, weak packages and unsafe code.

## Find your way

| Where                                | What                                                   |
| ------------------------------------ | ------------------------------------------------------ |
| `src/app/`                           | Pages and endpoints                                    |
| `src/security/`                      | Security headers                                       |
| `tests/`                             | Tests that run against the built site                  |
| [`SECURITY.md`](SECURITY.md)         | How we protect the system, and how to report a problem |
| [`docs/decisions/`](docs/decisions/) | Why the system is built this way                       |
| [`AGENTS.md`](AGENTS.md)             | How we work, for people and AI tools                   |

The requirements, the API specification and the threat model are kept outside the repository. Ask a
maintainer if you need them.

## Licence

[MIT](LICENSE)
