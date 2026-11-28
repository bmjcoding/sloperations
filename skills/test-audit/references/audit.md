# Audit workflow

- Use after [authoring gate](../SKILL.md#authoring-gate).
- Whole-subsystem campaigns: also require [CAMPAIGN.md](CAMPAIGN.md).

## Junk patterns

A valid test depends on intended behavior. It changes only when that behavior
changes and fails only when it regresses. Reject new matches unless the
[retention bar](../SKILL.md#retention-bar) identifies an independent contract.
Audit existing matches, first by what the test depends on:

- **The past:** asserts removed code, files or paths stay gone when restoring them
  changes no supported behavior; keep a required-absence test until a named replacement catches it.
- **Nothing:** no code change fails it. Assertion-free probes, self-comparisons,
  identity copiers, mocks implementing asserted behavior, and guarantees the
  browser, runtime or type checker already makes, such as a `<button>` rendering,
  a click firing or a typed field holding its type.
- **The implementation:** subject-generated expected values; private state,
  predicate, call-shape or call-order tests duplicating boundary proof; copied
  inventories/manifests/export lists; exact source/import/string greps.
- Repeated invocations/provider-local replays of shared helpers.
- Test-only exports/globals/wrappers; production paths called only by tests.
- Mocks pretending distinct APIs match.
- Fixtures supplying receipts, admission, callback ordering owner should produce;
  persistence asserted against store path never writes.
- Capability flags asserted instead of promised delivery/acknowledgement.
- Negative controls passing on unrelated guard or unreachable rejection.
- Names promising behavior inputs/assertions never exercise.

Rewrite a match against caller-visible behavior when no independent owner guards it.

## Candidate evidence

- Before editing: read full test, production owner, entry point, callers,
  callees, siblings, overlapping proof, CI routing, history. Dependency-backed
  claims: inspect dependency source/types. Read root/scoped instructions.
- Record each candidate's:
  - Exact name/location + detectable failure.
  - Non-test callers of covered production/support seam.
  - Stronger remaining owner proof, or why none needed.
  - History/reason it exists + deletion it unlocks.
  - Risk + focused validation command.
- Missing evidence: no deletion. Discovery read-only; report before edits.
  Prefer few high-confidence candidates. Parallel discovery may split independent
  owners.
- Delete obsolete seams/dead paths; move retained regressions to owner;
  consolidate generic package/dependency contracts.
- Prefer net-negative production LOC. Never add replacement implementation tests
  or turn uncertainty into cleanup.

## Validation and handoff

- Follow [proof policy](testing-policy.md#proof-policy).
  Never edit checkout during active test run. Run owner/sibling tests
  (`scripts/test-audit run FILE...`).
- Removed source greps/plan assertions: exercise owning executable/dry-run.
- Run targeted format, `git diff --check`; run `scripts/test-audit changed`
  to see the planned lint/format/typecheck/test selection for the changed
  paths, then `--run` it. If the repo has its own changed-files gate, dry-run
  it the same way before running it.
- Before landing removal batches, run `scripts/test-audit deadcode` (reports
  only orphans new vs base) and every dead-code check the repo has (unused
  dependencies, unused files, unused exports), including checks that only run
  on main: removed tests orphan support files/exports that ordinary PR checks
  miss.
- Inspect `git diff --numstat` and `scripts/test-audit loc`; get final
  independent review.
- Report causes, removed categories/seams, retained false positives, proof/cost,
  production versus test/support LOC, PR state, follow-ups.
- Commit/push/land only when authorized through the repo's normal maintainer
  workflow.
  Refresh from main + rediscover before another audit batch.
