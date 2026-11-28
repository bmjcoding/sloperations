# Review method

## Evidence ladder

Take every decisive claim as far down this list as is cheap, and say where it stopped.

1. **Said so.** Worthless on its own.
2. **Pointed at the line.** A real `path:line` at the pinned commit, or the dependency's source at
   its pinned version.
3. **Walked the path.** You traced the failure step by step from a reachable input, or showed that
   the bad case cannot happen.
4. **Ran it.** A test, script or command that calls the real code and fails when the claim holds.
   Run it on the base too when the base can run the same contract.
5. **Reproduced it** in the running application.

A finding needs level 3. A critical or high finding needs level 4: a test that fails on the head,
or a tool's error output. Below that, it is a question for the author, not a finding. A verdict is
`proven`, `refuted` or `inconclusive`. A noisy run or a changed environment makes it
`inconclusive`, never `proven`.

## Severity

- **critical:** data loss, security or authorization breach, or an outage on the intended path.
- **high:** wrong behavior callers will hit on the intended path.
- **medium:** wrong behavior on a realistic but less common path, or a documented-rule breach with
  a concrete cost.
- **low:** everything else. Report it only under "Overflow" or as advisory.

## False-positive filter

Drop a candidate, and record why, when:

- it existed before the change and the change neither worsens it nor makes it reachable;
- it needs an attacker to control something the deployment trusts, such as environment variables,
  CLI flags or the server's own config;
- no reachable input triggers it, or it needs a future change to matter;
- a framework, type or shared component already guarantees the property, and you cite where;
- it restates a lint, format or type rule a tool enforces;
- it is a style preference or code smell that no documented rule names;
- it duplicates another finding's root cause.

Never drop a compiler, test or security-tool failure the change caused on the strength of a
filter, a keyword or a confidence score. Never clear a security, authorization or data-integrity
claim without counterevidence on the path in question. A safe sibling path or a framework default
does not clear it.

## Stable IDs

An ID names the defect, not the line, so it survives shifted lines and re-checks. Build it from
the pass, a short slug for the rule or broken behavior, the path and the enclosing symbol:

```sh
printf '%s' "correctness|retry-enqueues-duplicate|src/submit.ts|submitJob" | git hash-object --stdin | cut -c1-8
```

Write it as `CR-<hash>`. Keep the same inputs on re-checks. When a rename or move changes the
path or symbol, keep the old ID and note the new location.

## Finding format

```md
**CR-3a9c41d2 · high · correctness** at `src/submit.ts:81` (`submitJob`), head `6dcb09b`, base `9049f12`

Trigger: the first submission succeeds, its response times out, and the client retries with the
same submission ID.
Failure: the retry enqueues a second job, because the insert does not enforce the ID's uniqueness.
Evidence: `npm test -- job-retry` fails on the head (expected 1 job, got 2) and passes on the base.
Fix: make the insert conditional on the submission ID.
```

Lead with the conclusion. Separate verified facts from judgment. Before anything leaves the
machine, check the text, quoted lines and command output for secrets and private details.

## Re-checks after a repair push

Review the new head against the open findings and the change since the last reviewed head,
`git diff <old-head> <new-head>`, plus anything that change invalidates. For each open ID, rerun
your original replay on the new head, never a test added by the repair, check that the root cause
is closed rather than special-cased, and mark it fixed with the passing output, still open or
superseded. The author's word that it is fixed is not evidence. A new critical or high defect
the repair introduced is a new finding. Report unrelated low-severity notes as advisory, and never
widen the review into new optional improvements.
