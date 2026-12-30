---
name: web-security-review
description: Review a change for the security risks of this web application - who may see what, tokens, sign-in, forged requests, personal data and leaking drafts. Use on every branch that changes a page, endpoint, query, sign-in, role, token, header, workflow or package, and when preflight reaches this step.
argument-hint: "optional base branch; default: main"
---

# Web security review

An agent that did not write the code does this. The threat model is kept outside this repository: ask
the developer for it, and stop when you can't get it. The agent reads that first, then the whole
change, and follows each input from where it arrives to where it is stored or shown. It changes
nothing.

## Ask of the change

- **Access.** Is every new page and endpoint closed until a check lets someone in? Does the check run
  on the server, for this product and this role, before any data is read? What happens when a person
  puts another product's name in the address?
- **Approval.** Can a figure be seen by more people than its approval allows, also in an export, a
  count, an error or a page title?
- **Tokens and sessions.** Is a token stored, logged or shown anywhere? Does withdrawing it, or taking
  away a role, work at once?
- **Changes.** Can another website cause this change? Does it need more than following a link?
- **Input.** Is it checked against what is allowed, with a limit on size? Does it reach a query, a
  page, an address or a file name?
- **Personal data.** Can a name, email or IP address get in, or end up in a log?
- **Copies.** Can a browser, Cloudflare or Vercel store a page that holds figures? Does a test version
  use real data?
- **Supply.** Is a new package needed, maintained, and what it says it is? Does a workflow gain rights,
  or run code from a fork with secrets?

## Report

For each finding: the file and line, who could do what, step by step, how bad that is (blocking,
should fix, or suggestion), and the smallest fix. Leave out what you can't show a path for. Name the
threats that you checked and found covered, and any threat that has no test or is missing from the
threat model.

Give the report to the developer only. Never put a finding that isn't fixed, or text from the threat
model, in a file, commit, issue or pull request: this repository is public.

This doesn't replace the full security review that a person signs off before real figures arrive.
