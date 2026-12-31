# Security

## Report a problem

Please don't open a public issue. Report it privately through
[Report a vulnerability](../../security/advisories/new), so we can fix it before others learn of it.

## How we protect the system

This is the design. Sign-in, and approval for use outside the organization, are still being built.

- Every page and endpoint is closed, unless its code says who may use it.
- Staff sign in with their organization's account. The server checks their role on every request,
  and someone without a role gets no further than a page that says so.
- Each product has its own token, and can only send and read its own figures. We store no token, only
  a hash of it.
- The system holds totals, never data about a person who uses a product.
- Figures stay internal until someone approves them for use outside the organization.
- Every pull request is scanned for secrets, weak packages and unsafe code.

These protections must hold for someone who has read all the code. We keep a more detailed threat
model outside this repository. Do you work on the system? Ask a maintainer for it.
