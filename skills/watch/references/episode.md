# Episode

An episode is one bounded watch of one pull request, from the head it started on.

## Limits

Read limits from the `remediation:` block of the review policy at the pinned base,
`git show <pr.base>:.review/policy.yaml`, never from the pull request's head. If that policy sets
`remediation.enabled: false`, stay read-only and do not edit or push. Use these defaults when no
policy exists; the user can set others for the session. Run one watch per pull request at a time.

| Limit | Policy key | Default |
| --- | --- | --- |
| Repair pushes | `max_automatic_pushes` | 2 |
| Attempts per finding, counting failed edits | `max_attempts_per_finding` | 2 |
| Wall clock, waiting included | `episode_wall_seconds` | 3600 (60 minutes) |
| Files changed since the start head | `patch_budget.max_distinct_files` | 5 |
| Symbols changed, counted from the diff's changed functions or types | `patch_budget.max_distinct_symbols` | 8 |
| Changed lines since the start head | `patch_budget.max_final_changed_lines` | 200 |
| Changed lines summed over every repair push | `patch_budget.max_cumulative_changed_lines` | 400 |
| Paths never touched | `protected_paths` | `.review/**`, `.git/**`, `.github/**`, `ci/**` |
| Model spend, where the harness meters it | `max_model_usd_per_episode` | $2.00 |

Nothing resets a counter except the user starting a new episode.

## Size caps

Measure after committing, on the exact outgoing `<commit>`:

```sh
(tmp=$(mktemp) || exit 1; trap 'rm -f "$tmp"' EXIT; for base in <start-head> <last-pushed-head>; do
  git diff --no-relative --ignore-submodules=none --numstat "$base" <commit> > "$tmp" || exit 1
  awk '$1=="-"||$2=="-"{b=1} {f++; n+=$1+$2} END{print f+0, n+0, b?"binary":"text"}' "$tmp"
  git diff --no-relative --ignore-submodules=none --name-status -z "$base" <commit> > "$tmp" || exit 1
  python3 -c 'import sys; print(sys.stdin.read().split("\0")[:-1])' < "$tmp"
done)
```

Each base prints files, lines and `binary` or `text`, then the change records. Add each push's
lines to `cumulative_lines`, even when a patch reverts an earlier repair. Check both paths of every
rename, on both diffs, against `protected_paths`. Stop as `needs_attention` if either `git diff`
fails, or if `binary` appears unless the user authorized binary edits.

## Ledger

Keep one JSON file beside the state file, written after every step:

```json
{"url": "...", "start_head": "<sha>", "deadline": 1764000600, "pushes": 1, "cumulative_lines": 38,
 "own_replies": ["inline:9001"], "items": {"inline:402": {"class": "verified", "revision": "...",
 "attempts": 1, "disposition": "fixed", "commit": "<sha>", "evidence": "npm test -- job-retry: 1 passed"}}}
```

After a push whose result is unclear, read state: if the host shows your commit as the head, the
push landed and counts once. Never spend a second attempt on a push that landed without an
acknowledgement.

## Stop early

End the episode as `needs_attention` on any of these, even with budget left:

- the same failure fingerprint returns after a fix, or a patch undoes an earlier one;
- an attempted repair makes no verified progress;
- a fix would cross the scope or size limits;
- `pr.auto_merge` becomes `true` while repairs are in flight.

When the only open requirement is a person's action, hand off at once as `waiting_for_human` or
`ready_for_handoff`, after reading state one last time.
