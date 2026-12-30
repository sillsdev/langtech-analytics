---
name: preflight
description: Get a branch ready for a person to review - checks, a look at whether the code is needed, clean and safe, then a draft pull request with only the open decisions. Use when work on a branch is done, or when asked to run preflight.
argument-hint: "optional base branch; default: main"
---

# Preflight

Do everything that needs no person first, then hand over a branch that is ready to review. Fix what
is clearly wrong and safe to fix. Collect the rest as decisions, and ask them once, at the end.

1. Commit the work, and merge the base branch in.
2. Run the `do-we-need-this` skill when the branch adds something new. Ask now if a large part could
   go, because the later steps would be wasted on it.
3. Run the `walkaround` skill.
4. Run the `web-security-review` skill. Skip it only when the change is text alone. Fix blocking
   findings, and add a test for each.
5. Run `pnpm check`. After any later change, run it again.
6. Push the branch and open or update a draft pull request. Never push to `main`.
7. Wait for the checks on GitHub, and fix what fails.

## The pull request

Write it for someone who knows nothing of the branch: the problem or purpose, what the branch changes,
and how it was tested. Describe the branch as it is now, not how it got there.

The pull request is public. Leave out security findings that aren't fixed, and give them to the person
who asked for the review instead.

## Report

Say which steps ran and what they found, and which did not run and why. Then list the decisions that
need a person, each with its options and your advice. A person reviews and merges.
