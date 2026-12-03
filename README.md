# sloperations

This repository contains agent skills and research on AI code review. Each
skill bundles its upstream material for offline use. Install or copy `watch`
with `diff-review`, which provides `scripts/prctl`.

## Skills

- [`skills/codebase-design`](skills/codebase-design/SKILL.md). Design deep
  modules behind clean seams, enforce import rules, make concurrent or
  crash-safe state writes converge, and run a requested architecture review.
- [`skills/debugging`](skills/debugging/SKILL.md). Reduce a bug, flaky failure,
  or slowdown to a minimal reproduction and test possible causes. Fix the code
  that first produces the wrong state, verify the fix twice against the
  baseline, and check benchmark results.
- [`skills/domain-modeling`](skills/domain-modeling/SKILL.md). Check domain
  terms against scenarios and code. Keep `CONTEXT.md` or `CONTEXT-MAP.md`
  and ADRs current.
- [`skills/grilling`](skills/grilling/SKILL.md). Ask the user questions about
  a plan and recommend an answer to each question until the user settles every decision.
- [`skills/planning`](skills/planning/SKILL.md). Write a spec, vertical-slice tickets,
  a map of decision tickets for work that spans sessions, a prototype that
  answers one question, or a decision log. Use the issue tracker or local
  Markdown under `.scratch/`.
- [`skills/research`](skills/research/SKILL.md). Document primary-source research
  in one Markdown file with citations, or trace code decisions through commits
  and pull requests in the conversation.
- [`skills/unslop`](skills/unslop/SKILL.md). Edit prose for clarity and remove
  patterns common in AI-generated writing.
- [`skills/test-audit`](skills/test-audit/SKILL.md). Write, review, and prune
  tests. The bundled `scripts/test-audit` CLI works in TypeScript and
  Python repos with no setup.
- [`skills/slop-cleanup`](skills/slop-cleanup/SKILL.md). Fix problems in
  agent-written code, tests, comments, docs, schema, logs, package manifests,
  and Dockerfiles in eight phases. The bundled `scripts/slop-check` checks
  docs and comments, structured logs against `log-contract.json`, schema
  against a migrated PostgreSQL catalog, and repository layout for uv, pnpm,
  and Dockerfiles. It fingerprints findings for the baseline and compares
  policy against a protected snapshot. The skill includes Python (uv), Node
  (pnpm), and Docker templates and a CI gate script. It uses `test-audit`,
  `codebase-design`, and `domain-modeling`. The checker needs Node 24 or later
  (26 by default), Python 3.14 or later for Python files (3.15 by default), and
  PostgreSQL 17 or later for schema checks. Install the pinned parsers once per
  checkout with `(cd skills/slop-cleanup/scripts && npm ci)`.
- [`skills/diff-review`](skills/diff-review/SKILL.md). Review a local diff or
  pull request in separate passes for standards, spec, and correctness. Report
  findings you can reproduce and trace to the change. For GitHub and Bitbucket
  Data Center, the skill uses `scripts/prctl` to read pull request state and
  post guarded, idempotent comments. The CLI needs Python 3.14 or later and uses
  the standard library. The skill rechecks findings after a fix is pushed.
- [`skills/watch`](skills/watch/SKILL.md). Follow reviews and checks on your
  pull request. With permission, fix verified findings, push, and reply with
  evidence. Stop when the skill reaches its limits or needs a person to act.
  The skill polls with `scripts/pr-wait`.
- [`skills/security-audit`](skills/security-audit/SKILL.md). Audit source code
  you own, answer a focused security question, or assess a third-party skill
  before installing or importing it. Record what you checked, test suspected
  findings, and identify what you cannot verify. Optional scanners such as
  Semgrep and Gitleaks run offline, if installed, with local rules and data.
- [`skills/doc-cards`](skills/doc-cards/SKILL.md). Render multi-card 2x PNG
  decks from Markdown or HTML fragments using bundled Geist and Geist Mono
  fonts, and export standalone HTML or SVG diagrams to transparent or
  solid-background PNG and SVG files. The CLI scripts need Node 24 or later and
  Playwright for image capture (`--html-only` compiles standalone HTML without
  Playwright).

## Install and update

On macOS or Linux, clone this repository or copy it to an offline machine. Run
`./install.sh` from the repository root.

```sh
./install.sh              # first install or link newly added skills
./install.sh --dry-run    # show what it would do
git pull && ./install.sh  # update a git checkout and link skills added since
```

`install.sh` links each folder in `skills/` into `~/.agents/skills/<name>` for
Codex and other Agent Skills tools and `~/.claude/skills/<name>` for Claude Code.
The links point to the checkout, so `git pull` updates installed skills. The
installer preserves existing files, folders, and links. If a destination is
occupied or unwritable, the installer names the path and exits with a nonzero
status. A link can succeed for one client and fail for the other. Fix the
reported path and rerun the installer.

If the installer refuses a path, use these commands with the affected skill
name in place of `grilling`.

- Move a folder, such as an upstream copy, outside both skill directories, for example
  `mkdir -p ~/skill-backup && mv ~/.agents/skills/grilling ~/skill-backup/`.
- Check a link with a command such as `readlink ~/.claude/skills/grilling`.
  Remove it with `rm` only if it points to a folder you moved aside or to an
  old location of this checkout.

Move aside the superseded `improve-codebase-architecture`, `grill-me`, `grill-with-docs`,
`diagnosing-bugs`, `wayfinder`, `to-spec`, `to-tickets`, `prototype` and `code-review` the same way,
then rerun the installer. Start a new Claude Code or Codex session to load
newly linked skills.

For Claude Code cloud sessions, commit the skills the repository needs under
`.claude/skills/`. For Cowork, upload and enable the skills in your Claude
account under Customize, then Skills.

The `code-review` skill in Claude Code can handle prompts like `review this PR`
without the safeguards in `prctl`. The built-in `/security-review` command
reviews pending changes on a branch and overlaps with `diff-review` and
`security-audit`. To disable both, add or merge
`{"skillOverrides": {"code-review": "off", "security-review": "off"}}` in
`~/.claude/settings.json` or in `.claude/settings.json` for one repository. You
can also invoke `diff-review` by name for pending changes and `security-audit`
by name for a repository or subsystem.

The skills run without access to upstream repositories. The `slop-cleanup`
checker gets its parsers from the npm registry or a mirror during `npm ci`.

## Pull request access

`prctl` and `pr-wait` need Python 3.14 or later. If `python3` is older, set
`PRCTL_PYTHON` to a supported interpreter. `prctl` reads tokens from the
environment and sends each only to its configured host over HTTPS. It never
prints tokens.

| Host | Variables | Token |
| --- | --- | --- |
| GitHub | `PRCTL_GITHUB_TOKEN`; `PRCTL_GITHUB_API` for Enterprise Server, such as `https://ghe.example.com/api/v3` | A fine-grained personal access token limited to the repository: Pull requests read (write to comment), Checks read, Commit statuses read. It must be able to call `GET /user`, so GitHub App installation tokens don't work. |
| Bitbucket Data Center | `PRCTL_BITBUCKET_URL` (base URL with any context path) and `PRCTL_BITBUCKET_TOKEN` | An HTTP access token. Atlassian's REST reference lists repository read for posting comments, but its HTTP access token guide groups pull request actions under repository write, which can also push unless branch permissions deny that account. Check on your server version. Writes also need the `X-AUSERID` response header. |

Give the reviewer a token without push access. If Bitbucket Data Center requires
write access, use a dedicated reviewer account and block pushes for that account
with branch permissions. Authors push with their own Git credentials. Pass
tokens only to `prctl` invocations so the repository checks do not inherit
them. Set `SSL_CERT_FILE` for a private certificate authority. See
[`skills/diff-review/references/prctl.md`](skills/diff-review/references/prctl.md).

## Research

[AI code review research](research/README.md) covers review platforms, a reference
service design for Bitbucket Data Center, Amazon EKS, and Amazon Bedrock, and
example review policy and result formats. [Skill source surveys](research/skill-sources/README.md)
record the upstream skills this repository adapts and list the license and
verdict for each skill.

## Following upstream

The skills are hand-maintained rewrites of upstream work, except for `slop-cleanup`,
which adapts one section in `references/gates.md`. The repository uses the
[MIT license](LICENSE), Copyright (c) 2026 SRA Syndicate LLC. Each skill bundles
a `LICENSE` or `LICENSE.txt` with the MIT grant and any notices for the upstream
material it adapts.

[`upstream/watch.json`](upstream/watch.json) records the upstream paths for each
skill and the last reviewed commit. [`upstream/watch.sh`](upstream/watch.sh)
uses the GitHub API to compare those paths with the upstream branch. Run it
manually or schedule it in your own monitor.

```sh
DRY_RUN=1 upstream/watch.sh   # show what changed upstream; changes nothing
upstream/watch.sh             # keep one issue open per entry while they differ
```

After applying relevant upstream changes, set `pin` in `watch.json` to the
upstream commit you reviewed.

## Development

```sh
sh tooling/test-audit/run-tests.sh   # the CLI's tests, on the default Python (3.15; floor 3.14)
sh tooling/slop-check/run-tests.sh   # slop-check's tests: Node >= 24, Python >= 3.14
sh tooling/install/run-tests.sh      # install.sh against throwaway HOME directories
sh tooling/prctl/run-tests.sh        # prctl and pr-wait against local fake hosts, on every Python >= 3.14 found
sh tooling/doc-cards/run-tests.sh    # doc-cards parser, font assets, and CLI HTML compilation on Node >= 24
```

The slop-check suite uses Docker or a local PostgreSQL installation to apply
migrations to a temporary database. It skips the migration tests when it cannot
start PostgreSQL. See [`tooling/slop-check/README.md`](tooling/slop-check/README.md).

Check a skill against the Agent Skills specification with
`uvx --from skills-ref agentskills validate skills/<name>`. The command fetches
`skills-ref` on its first run.
