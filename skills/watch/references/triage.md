# Triage

Classify each item before acting. Dedupe repeated signals that share one cause, such as the same
failure in two checks or a bot repeating a comment, and handle them once.

| Class | When | Action |
| --- | --- | --- |
| Verified, in scope | The replay shows the failure on the head, this pull request caused it, and the fix stays inside its scope. | Repair, then reply. |
| Refuted | The cited line, test or command shows the claim is false on the head. | Reply with the counterevidence. No code change. |
| Advisory | True but optional: style without a rule, a rare path, a small cost, extra tests or compatibility the goal doesn't need. | Decline in one line and list it as a follow-up. |
| Pre-existing | The base fails the same way, and this pull request doesn't make it worse. | Reply with the base evidence. No code change. |
| Infrastructure or flaky | A runner, network, quota or service failure, or a test that fails and passes on the same code. | Report it; a person or the CI system reruns it. No code change. |
| Needs a person | Any security, authorization, data-loss or billing claim, whether to fix or to dismiss; migrations or concurrency without a decisive replay; a real disagreement on intent; anything outside the pull request's scope; logs you can't read. | Stop on that item and name the decision needed. |

## Verifying a claim

- **Review comment:** restate it as a falsifiable claim, read the cited code at the head, and run
  the smallest test or probe that would fail if the claim is true. A comment on an outdated anchor
  still counts; check whether the defect moved rather than disappeared. When `thread_resolution` is
  in `incomplete`, GitHub REST leaves `resolved` null. A thread from an earlier `anchor_sha` whose
  claim no longer reproduces on `pr.head` is settled, so record it and skip it without replying. If
  it still reproduces but earlier replies suggest it was resolved, hand it to a person as
  `waiting_for_human` rather than repairing it blindly.
- **Failing check:** find the first causal error in its output, then reproduce it locally with the
  repository's own command for that check. A `missing` required check is pending until the deadline.
  Treat `failed`, `cancelled`, `action_required`, `stale`, `missing` and `other` as not passing,
  with `action_required` needing a person, and ignore `skipped` or `neutral` unless the name is
  required, where they do not pass. Every check run and status with a required name must pass, and
  when policy names a producer, `producer` must match.
- Use the base as a control when it can run the same command. A claim you can neither prove nor
  refute is inconclusive; ask, don't fix.
- Two replies on the same claim without agreement end the exchange: record both positions and
  hand it to a person.

## Replies

Lead with the disposition. Cite the commit, the command and its output, never a summary of them.
Check the reply for secrets and private details first. If team policy asks for attribution, start
with one line naming the agent and the person it acts for.

```md
Fixed in 1a2b3c4 (CR-3a9c41d2). `npm test -- job-retry` failed on 6dcb09b (expected 1 job, got 2)
and passes on 1a2b3c4. Pending the reviewer's re-check.
```

```md
Not changing this. `submitJob` is only called from `queue.ts:40`, which always passes an ID
(`git grep -n submitJob` lists one caller); the case in the comment cannot happen.
```

Use the key `<message id>:<revision>:<disposition>`, from the parent message, so a retry returns the
same reply and an edited claim gets a new one. A fix stays "pending re-check" until fresh evidence on the pushed head shows it, from the
reviewer or a check.
