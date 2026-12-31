# How we work on LangTech Analytics

For everyone who changes this code, person or AI. `README.md` says what the system is and how to run
it.

## Words we use

- **Product:** a tool that sends figures, such as Scripture Forge.
- **Period:** a day, a week from Monday to Sunday, a month, or an SIL fiscal quarter such as FY27Q1,
  which is October to December 2026.
- **Figure:** one whole number, for one metric of one product in one period.
- **Role:** what someone may do, for the whole system or for one product. Someone who signs in without
  one gets no access, colleagues included. `src/people/permissions.ts` has the roles.
- **Draft, owner approved, department approved:** how far the figures of a quarter are. Owner approved
  means that they are ready for the department to check. Only department approved figures may be shown to
  people without a role, which includes everyone outside SIL. Days, weeks and months have no status.
- **Final:** a quarter that the department approved. Its figures can't change until an approver reopens
  it.

## Security comes first

- Read the threat model before you change sign-in, roles, tokens, the API or the database, and update
  it when your change adds or removes a risk. It is kept outside this repository; ask a maintainer.
- Never write about a weak spot that isn't fixed, or about the infrastructure around the system, in
  code, commits, issues or pull requests. All of these are public. Tell a maintainer.
- Closed by default: a page or endpoint refuses everyone, unless its code says who may use it.
- Check roles on the server, for every request, in the one place that does this.
- Check all input against a list of what is allowed. Refuse the rest; never clean it up and go on.
- Never log tokens, cookies, or the content of a refused request.
- The system holds totals, never data about a person who uses a product.
- This repository is public. Use made-up figures and names in tests and examples.

## Code

- Prefer the simplest code that does the job. Don't add options or layers for later.
- Keep rules, such as how periods work, in plain functions that know nothing of the web or the
  database.
- A comment says why, about the code as it is now. History belongs in the commit message.
- When a check complains, fix the code. Turn a rule off only with a reason beside it.

## Tests

- Write the test first when you change behavior, and see it fail.
- Test what the code does for its caller, not how. Replace only what is outside our control.
- Every rule in the API specification and every threat has a test.
- No fixed waits and no retries to hide a test that sometimes fails. Find the cause.

## The API is a promise

Other teams call it from their own code. Within `/v1`, only add things. Anything that could break a
caller needs a new version.

## Decisions

Record a choice that others would question later in `docs/decisions/`: the next number, half a page,
with the options you turned down. Replace a decision with a new one; don't rewrite it. These records
are public: leave out who decided, costs, and anything about how our organization works.

## Pull requests

1. Work on a branch, on one subject.
2. Run the `preflight` skill, or do its steps yourself.
3. A person reviews and merges. An AI tool never approves or merges.
