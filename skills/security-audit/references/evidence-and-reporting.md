# Evidence and reporting

## Coverage ledger

The ledger is the coverage claim; "auth reviewed" is not. Keep it as a table outside the target:

| Entry point | Boundary control | Class | Reviewed paths | State | Result |
| --- | --- | --- | --- | --- | --- |
| `routes/export.ts:21` | `authz.ts:12` | access control | `jobs/export.ts` | candidate | `SA-665368f9` |

States are `planned`, `covered`, `candidate`, `blocked`, `deferred`, `out of scope` and
`not applicable`. `covered` and `candidate` list reviewed paths, `blocked` names the missing fact,
and the last three give a reason. Result holds the fingerprint and, once decided, its verdict.

## Deciding a candidate

- **Confirmed.** A second reader re-derived the trace from a reachable lower-trust entry point
  through the control to the effect. Record who challenged it and the evidence kind: source trace,
  local run or verified existing check. Critical or high needs a local run where safe and possible;
  if source alone is conclusive, label it source-only and name the execution limit.
- **Rejected.** You can complete "safe because `<control>` at `<path:line>` `<does what>` before
  `<sink>` on every reachable path", traced the input to a trusted origin, or show the sink is inert.
- **Proof gap.** Neither of those, including a candidate lacking a second reader or decisive runtime
  fact. Record the blocker and an owner check; it has no severity and is never closed silently. A
  candidate never reached in phase 3 stays an unchallenged `candidate` row, not a proof gap.

None of these rejects a candidate: trusting a library without checking that call in context, a
control on another path, after the effect or able to fail open, or a guarded sibling. Missing facts,
a failed build, "an operator could configure it" and "internal only" do not reject either.

Drop as a non-finding, with the reason, when the attacker must control what the deployment trusts,
such as environment variables, CLI flags or operator-only config; when only the actor's own data is
harmed; for a best practice with no affected principal; and for a scanner hit with no trace.

## Severity

Rate demonstrated impact and likelihood apart; overall severity never exceeds impact. Missing
deployment evidence lowers confidence, not severity; a required role lowers severity.

- **critical:** an unauthenticated actor gains code execution, the whole data store, or any account.
- **high:** an explicit control fully defeated with real consequences, such as authentication
  bypass, cross-tenant read or write, stored script against other users, or authenticated execution.
- **medium:** a real boundary violation with limited reach or uncommon preconditions.
- **low:** non-secret internals disclosed, or an effect needing sustained effort for little gain.
- **informational:** confirmed but minimal, mainly a step in a larger finding.

High and critical need an attacker position obtainable without an unproven earlier compromise.

## Fingerprints

Hash the class, an invariant slug, and the path and symbol where the control fails, never the line:

```sh
id="access-control|export-skips-owner|src/jobs/export.ts|exportFiles"
h=$(printf '%s' "$id" | shasum -a 256) && printf 'SA-%.8s\n' "$h"  # SA-665368f9 (or sha256sum)
```

## Finding format

```md
**SA-665368f9 · high · access control** at `src/jobs/export.ts:88` (`exportFiles`), commit `6dcb09b`

Principal: a viewer in workspace A. Entry: `POST /exports` at `src/routes/export.ts:21`.
Control: `requireOwner` at `src/authz.ts:12` guards `GET /files/:id`; no check runs in the job.
Result: the export includes workspace B's files. Evidence: local run of a two-tenant fixture.
Counterevidence: no gateway rule in the repository covers `/exports`; one would lower severity.
Impact high, likelihood medium, confidence high. Challenged by a fresh subagent.
Fix: call `requireOwner` per file inside `exportFiles`, at the control.
```

## Report

1. Commit, dirty state, scope, exclusions, budget, and "partial" when it is.
2. One paragraph on the confirmed risk, strongest controls kept and biggest coverage gaps.
3. Confirmed findings, worst first, in the format above.
4. Proof gaps as a table of title, trace, blocker and owner check, with no severity.
5. Hardening notes and controls worth keeping, one line each.
6. Coverage: ledger counts by state, the coverage check's result, and each tool's row. Mention
   rejected candidates only where they explain a coverage decision.

Adapted and rewritten from usestrix/strix at aa66dc2 under Apache-2.0; see [LICENSE](../LICENSE).
