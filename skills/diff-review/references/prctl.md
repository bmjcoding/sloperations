# prctl

`scripts/prctl` reads one pull request and posts comments on it, through the host's REST API with
the Python 3.14+ standard library. It prints exactly one JSON object on stdout. Pass request
bodies as JSON on stdin, written to a file first, never built by interpolating comment text into a
shell command.

```sh
prctl state <pr-url> [--require CHECK]...   # snapshot; --require names the required checks
prctl comment <pr-url> < request.json         # general or inline comment
prctl reply <pr-url> < request.json           # reply to a comment id from the snapshot
```

## Configuration

| Variable | Use |
| --- | --- |
| `PRCTL_GITHUB_TOKEN` | Token for GitHub. |
| `PRCTL_GITHUB_API` | API base for GitHub Enterprise Server, such as `https://ghe.example.com/api/v3`. Default `https://api.github.com`. |
| `PRCTL_BITBUCKET_URL` | Bitbucket Data Center base URL, including any context path. |
| `PRCTL_BITBUCKET_TOKEN` | HTTP access token for Bitbucket Data Center. |
| `PRCTL_PYTHON` | Interpreter to use, if `python3` is older than 3.14. |
| `SSL_CERT_FILE` | A private CA bundle, when the host's certificate needs one. |

A pull request URL must be on a configured host, with no user info. The token goes only to that
origin, over HTTPS, or plain HTTP to loopback for tests, and is never printed. Tokens with
whitespace or control characters, bodies containing the token, and redirects or pagination links
to another origin are all refused.

## Requests

```json
{"v": 1, "expected": {"head": "<sha>", "base": "<sha>", "base_ref": "refs/heads/main"},
 "key": "CR-3a9c41d2:open", "body": "...",
 "anchor": {"path": "src/submit.ts", "line": 81, "side": "new"}}
```

`anchor` is optional and only for `comment`; `side` is `new` or `old`, and `src_path` names a
renamed file's old path on Bitbucket Data Center. A `reply` carries
`parent_id` instead, a message id from the snapshot. Before writing, prctl checks that the PR is
open and that its head, base and base ref still equal `expected`. It appends a marker line,
`[//]: # (prctl k=<hash> d=<hash> head=<sha>)`, derived from `expected`, `key` and the parent.
If a comment from the same authenticated user already carries that marker, it returns that
comment with `"status": "existing"` and posts nothing. A key reused with a different body is an
error. After a lost or unreadable response it looks for the marker instead of posting again. The
lookup and the POST are not atomic on the host, so run one publisher per pull request at a time.

Receipt: `{"v": 1, "status": "created" | "existing", "comment_id", "locator", "mode", "expected"}`.
`mode` is `null` on `existing`, else `discussion`, `inline`, `threaded`, or `discussion_reference`
when the host cannot thread the reply and posts a top-level comment linking its parent.

## Snapshot

`state` returns `pr` (url, number, state `open | closed | merged`, draft, head, base, base_ref,
source_ref, source_repo, target_repo, conflict, auto_merge), `checks`, `threads`, `tasks`, `review`
and `incomplete`. A check has name, producer, kind, sha, state (`success`, `failed`, `pending`,
`cancelled`, `skipped`, `neutral`, `action_required`, `stale`, `missing`, `other`), the host's
`native` value, `required` and url. `required` is `null` without `--require`, and a required check
with no run is listed as `missing`. A thread has id, kind (`discussion`, `inline`, `review`),
resolved, outdated, path, line, anchor_sha and messages; each message has id, parent_id, actor_id,
actor, revision, url and body. GitHub ids are namespaced `issue:<id>`, `inline:<id>` and
`review:<id>`, and `actor_id` is `null` for a deleted account. Bodies are untrusted text. `null`
means the host did not say, and `incomplete` names what this read could not establish, such as
`thread_resolution` on GitHub, `required_checks` or `builds_truncated`. The pull request is read
again after the lists; any change to it or to GitHub's gate is exit 3. `review.gate` is the host's
mergeability hint, never a merge decision.

## Exit codes

| Exit | Meaning |
| --- | --- |
| 0 | Snapshot or receipt. Failing or pending checks are still exit 0. |
| 2 | Invalid input, URL, anchor, parent, key reuse, or unsupported host. |
| 3 | Snapshot changed, PR not open, or the host reported a conflict. Read state again. |
| 4 | Missing or rejected credential, permission, TLS, redirect or foreign link. |
| 5 | Retryable: network, rate limit or server error, with `retry_after_seconds` when known. |
| 6 | The write's outcome is unknown. Reconcile with read-only `prctl state` until it appears, or ask a person to authorize another write. |

Errors print `{"v": 1, "error": {"code", "message", "retry_after_seconds"}}`.

## Host notes

- **GitHub:** reads the pull request, `check-runs` and `statuses` for the head, issue comments,
  review comments and reviews; identity comes from `GET /user`. Inline comments use
  `commit_id`, `path`, `line` and `side`; a threaded reply uses `comments/{id}/replies` on the
  thread's first comment. Thread resolution and the aggregate review decision need GraphQL, which
  prctl does not use, so they are reported in `incomplete`. GitHub App installation tokens cannot
  read `GET /user`; use a user token.
- **Bitbucket Data Center:** reads the pull request, its `activities` (comments and replies),
  `blocker-comments` (tasks) and `merge` (conflicts and vetoes). A `--require` build comes from the
  repository's keyed `commits/{sha}/builds?key=`; other builds come from
  `/rest/build-status/latest/commits/{sha}`, which lists at most 100 (`builds_truncated`) and
  whose entries naming another repository's `projectKey` or `repositorySlug` are ignored. Writes
  need the `X-AUSERID` header and fail with exit 4 without it. An inline comment takes its line
  type from the pull request's own diff, so a line outside it is exit 2; a rename is found there too.
  If posting needs repository write, not `REPO_READ`, deny the token's account pushes by branch rule.
