---
name: test-audit
description: "Writing/changing/reviewing/sweeping tests: reject duplicate or implementation-coupled proof; remove test-only production seams."
license: MIT. LICENSE.txt has complete terms
---

# Test Audit

- Authoring gates every new/changed test.
- Audits: remove low-value proof in coherent owner batches; never chase deletion counts.
- Whole-subsystem campaign: read [CAMPAIGN.md](references/CAMPAIGN.md) first.

## Authoring gate

Before adding test, answer:

1. Protected observable behavior, invariant, or independent contract?
2. Credible regression that makes it fail?
3. Why existing proof misses it? Each contract: one primary owner at strongest
   boundary. Another layer needs distinct transport/lifecycle risk. Extend
   tables/shared fixtures; consolidate repeated setup.
4. Export, flag, wrapper, injection hook with no production caller needed?
   Move proof to real boundary instead.

- Use [boundary and cost guide](references/writing-tests.md), or
  [real-app proof](references/real-app.md) when only the running app proves it.
- When building test-first by request or repo policy, work one slice at a time.
  Write one failing test, add only the code that passes it, and use the result
  to choose the next slice. Never write a batch of tests ahead of the code.
- Regressions must fail before the fix for the intended reason, not fixture
  setup, and pass after repair; report unavailable baseline proof.
- One owner regression covers bug; never replay at every crossed layer.
- Behavior-preserving refactors should not break test.

## Junk patterns

- Unless the retention bar keeps them, reject duplicate contracts, test-only seams,
  and tests depending on the past, nothing or implementation: removed-code checks,
  self-comparisons, platform guarantees, mocks supplying asserted behavior,
  subject-generated expected values, call shape, source greps and copied inventories.
- Fixtures must not fabricate owner receipts/order or claim persistence path
  never writes.
- Negative controls must fail at intended guard; names must match exercised behavior.
- Auditing candidates: use [full checklist](references/audit.md#junk-patterns).

## Retention bar

- Keep independent API, SDK, protocol, config, migration, storage, security, platform,
  default, prompt-byte, generated-language, package, release, architecture and
  observable-ordering contracts, plus credible regressions. Static/slow ≠ disposable.
- Source inspection must be the cheapest independent guard of a user-facing key,
  byte or path, and survive identifier-only refactors.
- Baseline failures may be product bugs. Reproduce and repair the owner; never
  delete the test for them.

## Scripts

- `scripts/test-audit` works in JS/TS and Python repos with no setup (any
  Python ≥3.14 or uv). Never skip it because the repo has no Python; never
  install it, or anything for it, as a project dependency. See
  [tooling](references/tooling.md).

## Audit and validation

- Before audit edit: read [candidate evidence and workflow](references/audit.md#candidate-evidence);
  inspect full owners/callers/history; record remaining proof before deletion.
- Delete obsolete production seams with tests; never optimize for deletion counts.
- Follow [proof policy](references/testing-policy.md#proof-policy); never edit a
  checkout during an active test run; run owner/sibling proof
  (`scripts/test-audit run`) + changed checks (`scripts/test-audit changed`);
  then get an independent review.
- Report causes, retained contracts, proof/cost, production versus test LOC,
  follow-ups. Commit/push/land only with task authority.

## References

- [references/audit.md](references/audit.md): audit workflow, junk-pattern checklist, candidate evidence, validation.
- [references/CAMPAIGN.md](references/CAMPAIGN.md): whole-subsystem test-pruning campaign.
- [references/writing-tests.md](references/writing-tests.md): behavioral integration proof, test value and cost, regression authoring.
- [references/boundary-scenarios.md](references/boundary-scenarios.md): request, paid-work, recovery, default, and measurement proof contracts.
- [references/fixtures.md](references/fixtures.md): temporary directories, module mocks, database cleanup, background workers, subprocess fixtures.
- [references/testing-policy.md](references/testing-policy.md): proof policy and test failure policy.
- [references/tooling.md](references/tooling.md): `scripts/test-audit` commands, options, exit codes.
- [references/real-app.md](references/real-app.md): read when proof must come from the running app, such as a UI, CLI session or service.
