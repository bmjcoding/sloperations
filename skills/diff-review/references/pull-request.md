# Reviewing a pull request

The reviewer reads code and posts comments. Give it a token that cannot push, or on Bitbucket Data
Center deny push for its account by branch permission. It never approves, merges, resolves threads
or changes required checks. `prctl` below means this skill's `scripts/prctl`; its environment, exit
codes and JSON are in [prctl](prctl.md).

## Budget

Read the keys below from the `review:` block of the review policy at the pinned base, after
fetching it: `git show <pr.base>:.review/policy.yaml`, never from the change under review. Use these
defaults when no policy exists; the user can set others for the session.

| Limit | Policy key | Default |
| --- | --- | --- |
| Reviews per pull request | fixed | one full review, then at most two re-checks, each on a new snapshot |
| Wall clock per head, excluding the repository's checks | `wall_deadline_seconds` | 600 (10 minutes) |
| Model calls, counting the session as one and each subagent, retry and replay | `max_model_calls_per_head` | 3 |
| Input tokens across all calls | `max_input_tokens_per_head` | 48,000 |
| Billed output tokens, including reasoning | `max_billed_output_tokens_per_head` | 5,000 |
| Model spend | `max_model_usd_per_head` | $0.50 |
| Published findings | fixed | 5, with the rest listed as overflow |

Enforce the call count and the deadline yourself. Apply the token and cost limits where the
harness reports usage, and otherwise say they were not metered. With three calls, run the passes
one after another in the session and keep two subagents for independent replay. When a limit
runs out, stop and publish what is proven, marked `incomplete`.

## Procedure

1. **Bind to the snapshot.** Save it outside the checkout, `tmp=$(mktemp)` then
   `<diff-review-dir>/scripts/prctl state <url> > "$tmp"`, and use it only on exit 0. Keep
   `pr.head`, `pr.base` and `pr.base_ref` as `expected`. Skip a closed or draft pull request unless
   asked. From the remote whose URL matches `pr.target_repo`, fetch the head and `pr.base_ref`,
   then check that `pr.head` and `pr.base` both resolve with `git rev-parse --verify`:
   - GitHub: `git fetch <remote> pull/<number>/head <base-branch>`
   - Bitbucket Data Center: `git fetch <remote> refs/pull-requests/<id>/from <base-branch>`

   Review in a detached worktree with hooks off,
   `git -c core.hooksPath=/dev/null worktree add --detach <dir> <head>`, and diff against
   `git merge-base <head> <base>`.
2. **Run the deterministic checks** from step 2 of the skill. Reuse a result from the snapshot's
   `checks` only when its `sha` is the head, its `producer` is the expected CI system and it ran
   the same target-branch command.
3. **Review** with steps 3 to 6 of the skill.
4. **Publish** each kept finding with `prctl comment`, key `<ID>:open`, and an anchor when its line
   is in the diff, including `src_path` for a renamed or copied file on Bitbucket Data Center. On
   `invalid_anchor`, post it without the anchor and name `path:line` in the body. Then post one
   summary comment, key `summary:<head>`: head, base, the counts per pass, the safety facts, the
   questions, overflow, uncovered areas, and the budget used.
5. **Handle exit codes.** On 3, read state again; if the head or base moved, the review is
   `superseded` and the next one is a new round. On 6, do not repost automatically. Reconcile with
   read-only `prctl state` until the comment appears, or ask a person to authorize another write. On
   4, stop and report the missing capability. On 5, wait `retry_after_seconds` (or 60) once, then
   stop.

## Re-check after a repair push

When asked again on the same pull request, read state. A new `head`, `base` or `base_ref` is the
next round. Re-check as the method says, then reply on each finding's thread with `prctl reply`, key
`<ID>:fixed` or `<ID>:still-open`, quoting the rerun evidence, and post a new summary for the head.
A finding is fixed only on evidence from the pushed head.

## Outcome

Finish each round as one of:

- `complete`, with findings or none;
- `incomplete`, naming the uncovered requirement or the budget or tool that ran out;
- `superseded`, when the head, base or policy changed mid-review;
- `cancelled`, when a person stopped it or the pull request closed.

Report publication failures separately from the review's own outcome.
