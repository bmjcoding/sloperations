# sloperations

This repository contains self-contained agent skills and research on AI code
review. Each skill holds its upstream material in its own folder, so it works
offline; only `watch` depends on `diff-review` for `scripts/prctl`, so install or
copy those two together.

## Skills

- [`skills/codebase-design`](skills/codebase-design/SKILL.md): design deep
  modules behind clean seams, enforce import rules, make concurrent or
  crash-safe state writes converge, and run a requested architecture review.
- [`skills/debugging`](skills/debugging/SKILL.md): diagnose a bug, flaky failure or
  slowdown from a shrunk reproduction and falsifiable hypotheses, fix it where the bad state
  starts, confirm it twice against the baseline, and vet benchmark numbers.
- [`skills/domain-modeling`](skills/domain-modeling/SKILL.md): sharpen domain
  terms against scenarios and code, and keep `CONTEXT.md` (or `CONTEXT-MAP.md`)
  and ADRs current.
- [`skills/grilling`](skills/grilling/SKILL.md): interview the user about a
  plan in rounds of questions, each with a recommended answer, until every
  decision is settled.
- [`skills/planning`](skills/planning/SKILL.md): write a spec, vertical-slice tickets, a map of
  decision tickets for work too big for one session, a prototype that answers one question, or a
  decision log, on the repository's issue tracker or as local Markdown under `.scratch/`.
- [`skills/research`](skills/research/SKILL.md): investigate a topic from primary
  sources into one cited Markdown file, or trace why code is the way it is in the
  conversation through commits and pull requests.
- [`skills/unslop`](skills/unslop/SKILL.md): numbered rules for cutting AI
  tells and dead weight from prose.
- [`skills/test-audit`](skills/test-audit/SKILL.md): write, review and prune
  tests. It bundles a CLI, `scripts/test-audit`, that works in TypeScript and
  Python repos with no setup.
- [`skills/slop-cleanup`](skills/slop-cleanup/SKILL.md): clean up agent-written
  debt across code, tests, comments, docs, schema, logs, package manifests and
  Dockerfiles, in eight phases. It bundles `scripts/slop-check`, a deterministic
  checker (docs and comments, structured logs against `log-contract.json`,
  schema against a migrated PostgreSQL catalog, tree-shape rules for uv, pnpm
  and Dockerfiles, and a finding-fingerprinted baseline with a policy
  comparison), plus templates for Python (uv), Node (pnpm), Docker and a CI
  gate script. It needs Node 24 or later (26 by default), parsers pinned in
  its lockfile (`(cd skills/slop-cleanup/scripts && npm ci)`, once per
  checkout), Python 3.14 or later (3.15 by default) for Python files, and
  PostgreSQL 17 or later for the schema check. It composes `test-audit`,
  `codebase-design` and `domain-modeling`.
- [`skills/diff-review`](skills/diff-review/SKILL.md): review a local diff or a
  pull request in separate standards, spec and correctness passes, keeping only
  findings the change caused and a replay proved. As a reviewer on GitHub or
  Bitbucket Data Center, it publishes through `scripts/prctl`, a standard-library
  CLI for Python 3.14 or later that reads pull request state and posts guarded,
  idempotent comments, and it re-checks findings after a repair push.
- [`skills/watch`](skills/watch/SKILL.md): follow your own pull request's
  reviews and checks, read-only until told to fix and push, then fix what is
  verified, push, reply with evidence, and stop at bounded limits or when a
  person must act. It calls `prctl` from
  `diff-review`, so install both, and bundles `scripts/pr-wait` for polling.
- [`skills/security-audit`](skills/security-audit/SKILL.md): audit code you own for security
  vulnerabilities from source, answer a focused security question, or vet a third-party skill before
  installing or importing it, with a coverage ledger, challenged candidates and named proof gaps.
  Scanners such as Semgrep and Gitleaks are optional and run only if installed, offline, with local
  rules and data.

## Install and update

Clone this repository (or copy its folder onto an offline machine) and run `./install.sh` from
the checkout (macOS and Linux):

```sh
./install.sh              # first install or link newly added skills
./install.sh --dry-run    # show what it would do
git pull && ./install.sh  # update a git checkout and link skills added since
```

`install.sh` links each folder in `skills/` into `~/.agents/skills/<name>`, which Codex and other
Agent Skills tools read, and `~/.claude/skills/<name>`, which Claude Code reads. Because they are
links, `git pull` updates installed skills. It leaves links that already resolve to this checkout
alone, and never replaces or deletes existing files, folders or other links. If a destination is
occupied or unwritable, it names the path, leaves that skill unlinked and exits non-zero. A
mid-run error on the second client can still leave the first link in place; fix it and rerun.

For each path it refuses (`grilling` stands for the skill's name below):

- A folder, such as an upstream copy: move it outside both skill directories, for example
  `mkdir -p ~/skill-backup && mv ~/.agents/skills/grilling ~/skill-backup/`.
- A link: check it, for example `readlink ~/.claude/skills/grilling`, and `rm` it only if it
  points at a folder you moved aside or at an old location of this checkout.

Move aside the superseded `improve-codebase-architecture`, `grill-me`, `grill-with-docs`,
`diagnosing-bugs`, `wayfinder`, `to-spec`, `to-tickets`, `prototype` and `code-review` the same way,
then rerun.
Start a new Claude Code or Codex session to pick up newly linked skills. Claude Code cloud sessions
don't read this machine's `~/.claude/skills`; commit the skills a repository needs into its
`.claude/skills/`. Cowork uses only skills uploaded and enabled on your Claude account, under
Customize, then Skills.

Claude Code ships a bundled `code-review` skill that overlaps with `diff-review` on prompts like
"review this PR" and bypasses `prctl`'s guards, and a built-in `/security-review` command that
reviews a branch's pending changes and overlaps with `diff-review` and `security-audit`. Turn them
off by adding or merging `{"skillOverrides": {"code-review": "off", "security-review": "off"}}` in
`~/.claude/settings.json`, or `.claude/settings.json` for one repository, or invoke `diff-review`
by name for pending changes and `security-audit` by name for a repository or subsystem.

Nothing in a skill folder needs network access to an upstream repository.
slop-cleanup's checker also needs `npm ci` once, from the npm registry or a mirror
of it.

## Pull request access

`prctl` and `pr-wait` need Python 3.14 or later; set `PRCTL_PYTHON` if `python3`
is older. `prctl` reads tokens from the environment, sends each only to its
configured host over HTTPS, and never prints them.

| Host | Variables | Token |
| --- | --- | --- |
| GitHub | `PRCTL_GITHUB_TOKEN`; `PRCTL_GITHUB_API` for Enterprise Server, such as `https://ghe.example.com/api/v3` | A fine-grained personal access token limited to the repository: Pull requests read (write to comment), Checks read, Commit statuses read. It must be able to call `GET /user`, so GitHub App installation tokens don't work. |
| Bitbucket Data Center | `PRCTL_BITBUCKET_URL` (base URL with any context path) and `PRCTL_BITBUCKET_TOKEN` | An HTTP access token. Atlassian's REST reference lists repository read for posting comments, but its HTTP access token guide groups pull request actions under repository write, which can also push unless branch permissions deny that account. Check on your server version. Writes also need the `X-AUSERID` response header. |

Give the reviewer a token that cannot push; on Bitbucket Data Center, if write is
required, use a dedicated reviewer account whose pushes branch permissions deny.
The author's pushes use their own Git credential, not these tokens. Pass tokens
to `prctl` invocations only, never by exporting them into a shell that runs the
repository's checks. Set `SSL_CERT_FILE` for a private CA. The full contract is in
[`skills/diff-review/references/prctl.md`](skills/diff-review/references/prctl.md).

## Research

[AI code review research](research/README.md) covers review platforms, a reference
service design for Bitbucket Data Center, Amazon EKS, and Amazon Bedrock, and
example review policy and result formats. [Skill source surveys](research/skill-sources/README.md)
record the upstream skills this set adapts, with each one's license and verdict.

## Following upstream

Every skill except slop-cleanup is a hand-maintained rewrite of upstream skills;
slop-cleanup is original apart from one adapted section in `references/gates.md`.
The repository is MIT licensed, Copyright (c) 2026 SRA Syndicate LLC; see [`LICENSE`](LICENSE).
Each skill's bundled `LICENSE` or `LICENSE.txt` carries that grant and the notices of the upstream
material it adapts, so a skill folder copied on its own keeps both.
[`upstream/watch.json`](upstream/watch.json) records the upstream paths each skill
draws from and the commit they were last reviewed at.
[`upstream/watch.sh`](upstream/watch.sh) compares those paths with the upstream
branch through the GitHub API. Nothing runs it on a schedule in this repo: run
it by hand, or from whatever monitors the upstreams.

```sh
DRY_RUN=1 upstream/watch.sh   # show what changed upstream; changes nothing
upstream/watch.sh             # keep one issue open per entry while they differ
```

After porting what matters into the skill, set `pin` in `watch.json` to the
upstream commit that was reviewed.

## Development

```sh
sh tooling/test-audit/run-tests.sh   # the CLI's tests, on the default Python (3.15; floor 3.14)
sh tooling/slop-check/run-tests.sh   # slop-check's tests: Node >= 24, Python >= 3.14
sh tooling/install/run-tests.sh      # install.sh against throwaway HOME directories
sh tooling/prctl/run-tests.sh        # prctl and pr-wait against local fake hosts, on every Python >= 3.14 found
```

The slop-check suite applies real migrations to a throwaway PostgreSQL when
Docker or a local PostgreSQL is available, and skips those cases otherwise; see
[`tooling/slop-check/README.md`](tooling/slop-check/README.md).

Check a skill against the Agent Skills specification with
`uvx --from skills-ref agentskills validate skills/<name>` (fetches skills-ref on
first run; the skills themselves need no network).
