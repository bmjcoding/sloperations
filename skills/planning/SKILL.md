---
name: planning
description: Turn discussed work into a spec, vertical-slice tickets with blocking edges, a map of decision tickets for work too big for one session, a throwaway prototype that answers one design question, or an evidence-linked decision log. Use when the user asks for a spec or PRD, to break work into tickets or issues, to chart the open decisions in a large effort, to prototype a behavior or layout before deciding, or to keep a decision trail. For a standalone design interview, use grilling.
license: MIT. LICENSE has complete terms
---

# Planning

Write a plan artifact only when the user asks for that artifact. When a decision needs the user,
load `grilling`. If it isn't available, ask in rounds with a recommended answer each, and stop after
each round. Use `domain-modeling` for the project's terms. Read the code the plan touches and the
area's ADRs first, and write in the glossary's terms. Leave out file paths and code, which go stale,
except a prototype snippet that states a decision more precisely than prose, such as a reducer or
schema; trim it and say where it came from.

## Where plans live

Use the issue tracker the user or the repository's agent instructions name, and get approval of
the drafts before creating remote issues. Otherwise write Markdown under `.scratch/<effort>/`:
`spec.md`, `map.md`, and one file per ticket at `issues/NN-<slug>.md`, numbered from `01` with
blockers first. A ticket file starts like this:

```markdown
# NN: <title>

Type: <slice | research | prototype | grilling | task>
Status: <open | claimed | resolved | dropped>
Blocked by: <NN, NN | None>
```

## Spec

Write it from the conversation and the code; don't interview. A decision the spec needs but the
discussion lacks goes to `grilling` or a decision map, not into the spec as a guess.

1. Name the seams the feature will be tested at, in the sense `codebase-design` uses: existing over
   new, the highest that works, as few as possible. Check them with the user.
2. Write **Problem** and **Solution** from the user's view; **User stories**, a long numbered list
   of "As a <actor>, I want <feature>, so that <benefit>" covering every aspect; **Implementation
   decisions**, such as modules, interfaces, schema, API contracts and architectural choices;
   **Testing decisions**, meaning which modules are tested at which seams and the similar tests
   already in the repo; **Out of scope**; and **Further notes**.

## Tickets

1. Cut the work into vertical slices. Each is a narrow path through every layer it needs, such as
   schema, API, UI and tests, verifiable on its own and small enough for one fresh agent session.
   Preparatory refactoring that makes the change easy comes first. List only true prerequisites as
   blockers.
2. A mechanical change that breaks many call sites at once, such as renaming a column, can't land
   as one green slice. Expand by adding the new form beside the old. Migrate call sites in batches,
   one ticket per package or directory, each blocked by the expand and keeping checks green.
   Contract by deleting the old form, blocked by every batch. If batches can't pass alone, they
   share an integration branch and block a final integrate-and-verify ticket.
3. Show the breakdown as a numbered list of title, blockers and the behavior each makes work. Ask
   whether the granularity and edges are right and what to merge or split, until the user approves.
4. Publish blockers first so edges cite real numbers. On a tracker, use its native blocking link,
   make each ticket a child of the source issue, and leave that issue unchanged. Each body has
   **What to build**, the end-to-end behavior from the user's view, and **Acceptance criteria** as
   checkboxes.

## Decision map and prototype

- Read [references/decision-map.md](references/decision-map.md) when the effort is too large or
  unclear for one session, or the user names an existing map.
- Read [references/prototype.md](references/prototype.md) when a question about how something
  behaves or looks blocks a decision.

## Decision log

A durable architecture decision is an ADR through `domain-modeling`, not a log row. For long or
unattended work a person reviews later, log each fork chosen, unit finished with its check result,
pivot or revert with its trigger, and blocker, one row per iteration in loops:

```sh
<planning-skill-dir>/scripts/log-decision.sh .scratch/<effort>/decisions.tsv <phase> <decision> <why> <evidence> <result>
```

Evidence is a pointer, such as a commit, `path:line` or artifact path, never prose. Result is the
outcome, such as `tests green`, `reverted` or `inconclusive`. Keep the log out of git unless a
reviewer needs it. Never edit or delete a row; add one that supersedes it. Before handing back,
check that each row of this run is a real decision or action whose evidence resolves and shows the
claim, and add rows for unlogged forks and corrections.
