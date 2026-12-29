---
name: walkaround
description: Look at a whole branch and ask whether its code is something we would be proud of - one job done in one place, clear names, nothing dead or doubled - and tidy it without changing behavior. Use when a feature or a round of fixes is done, when preflight reaches this step, or when asked whether code is clean.
argument-hint: "optional base branch; default: main"
---

# Walkaround

Before a flight, a pilot walks around the whole aircraft. This does the same for a branch. The code
works; the question is whether it is good code. Each fix looks at one problem, so only a look at the
whole branch finds two parts that do one job, or names that describe an earlier version.

A session defends code that it wrote. So a fresh agent does the walkaround, edits included. Give it
the base branch, the purpose of the branch and this file. Don't explain or defend the code.

## Steps

1. Read the whole change (`git diff origin/<base>...HEAD`, and uncommitted work) as someone who sees
   it for the first time.
2. Look for, and fix:
   - two parts that do one job, or new code that repeats a function we already have;
   - a name, comment or document that describes an earlier version;
   - code that nothing uses any more, also outside the change;
   - a true/false argument that makes one function do two things;
   - stored values that could be worked out from other values;
   - functions that only work when called in a certain order, with nothing that says so;
   - a check for something that can't happen there, or a layer that only passes things on;
   - rules mixed with web or database code;
   - more code than the problem needs.

   Give the tests the same look.

3. Read your own changes. Undo any that change behavior, unless a test shows that it fixes a bug. A
   suspected bug is a guess until a test shows it.
4. Run `pnpm check`.
5. Report each change with its file and line, each bug with the behavior before and after, and
   proposals that need a person's decision. Don't commit.

Adapted from [bloom-team-skills](https://github.com/BloomBooks/bloom-team-skills); see
`THIRD-PARTY-NOTICES.md`.
