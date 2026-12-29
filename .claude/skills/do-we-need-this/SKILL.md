---
name: do-we-need-this
description: Have a fresh agent ask whether each thing that a plan or branch adds should exist at all, or whether something we have, a line of documentation, or nothing would do. Use on a plan before it is built, when preflight reaches this step, or when asked whether we need something.
argument-hint: "a plan, or a branch; default: the current branch"
---

# Do we need this?

Other reviews ask whether code is right. This one asks whether we should have it. Dropping an idea
costs least before it is built, so a plan is the best time to ask.

1. **List what the change adds:** each page, endpoint, setting, table, package and option, with its
   size in lines. Say what each does. Leave out why it was added and any doubts, so that the list is
   neutral. Leave out plain fixes and moved code.
2. **Start one agent that did not work on the change.** Give it the list, the goal, and the text
   under "For the reviewer".
3. **Check its facts** for each DROP and SMALLER. Withdraw a verdict that rests on a wrong fact.
4. **Ask the developer** about the rest, with what would be lost. Remove nothing without an answer.

## For the reviewer

Assume that the code is correct and well written. A small team maintains this system for years, so
everything in it has a cost each year. For each thing in the list:

1. Before you open the code, write down who would notice if it were not there, how often, and what
   shows that this happens at all.
2. Name the cheapest way to get most of the benefit: something we have, a line of documentation,
   asking a person, or nothing.
3. Search the code to see whether that would work.
4. Say KEEP, DROP or SMALLER, how many lines would go, and what would be lost.

The case for keeping something has to be made. A situation that one can imagine doesn't make it; a
requirement, a threat in the threat model, or a failure that happened does. A wrong DROP costs
trust, so "all of it earns its place" is a good answer when it is true. Read only; change nothing.

Adapted from [bloom-team-skills](https://github.com/BloomBooks/bloom-team-skills); see
`THIRD-PARTY-NOTICES.md`.
