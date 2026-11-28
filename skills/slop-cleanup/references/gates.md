# Gates

Every rule names the fault it catches. Rules with a legacy backlog enter through the
finding-fingerprinted baseline and burn down one rule or subsystem at a time. A heuristic rule blocks
only after a labeled sample on the target stack shows fewer than 10% "not useful" hits; above that it
is narrowed, made a warning, or removed.

## Stopping a repeated mistake

A mistake recurs when two distinct incidents of the same fault appear in the ledger, or in reverts
or review comments already in view; corroborating records of one incident count once. Read existing
checks and CI first. An existing unwired or broken check is the fix. Otherwise pick the first level
that works:

1. **Architecture.** One owner and one supported way, enforced seams through `codebase-design`, and
   one source of truth instead of hand-synced lists.
2. **Types** under which the bad state does not compile.
3. **An executable check** whose error names the fix, in the first form that fits: a rule in a
   maintained linter's config with its report read through `[baseline.reports]`, a `[files]` entry
   in `cleanup.toml` for file presence or one required or denied line, or a `gate.sh` step for a
   tool's own pass or fail with no backlog such as a lock in sync or a frozen install. Leave out
   checks needing a new parser in `slop-check`. Behavior tests go through `test-audit`.
4. **Guidance** in agent instructions, only for judgment calls no check can make. A mistake that
   recurs despite guidance moves up a level.

Only level 3 checks and level 4 guidance land in the phase 5 gate commit. Level 1 structural changes
escalate in phase 7 via `codebase-design`; level 2 type changes land as a phase 6 batch if
behavior-neutral or escalate in phase 7. Until a level 1 or 2 change lands, the gate commit carries
the first level 3 or 4 form that works. Prove each new level 3 check on a planted past instance,
baseline unchanged: clean for a pass, the fault planted for a failure naming the rule, removed for a
pass. Refresh a linter's report and exit status before every run, shrink included; if the baseline
already holds the fault, clean the input and run `check --shrink` once in the disposable copy first.
Plant in a throwaway file as in `codebase-design`'s *Enforcing a seam* when the rule scans new
files, or edit or remove the actual input in a disposable copy when the rule reads an existing file
or lockfile. A heuristic rule still needs the labeled sample above, under 10% "not useful" hits,
before it blocks. Prove a level 2 type change with a construction that fails to compile.

## Floors and templates

Floors: Python 3.14, Node 24, PostgreSQL 17. Defaults: Python 3.15, Node 26, PostgreSQL 19 (the
`.python-version`, the Dockerfiles, the gate's database, and the test runs). Linters and type checkers
target the floor (`py314`, `pythonVersion` 3.14, `@types/node` 24), so code they pass runs on every
supported version. Every tool at its latest stable release, pinned exactly. Copy the templates, then
own them:

| Template | Holds |
| --- | --- |
| [`cleanup.toml`](../templates/cleanup.toml) | The frame: roots, checks, schema, `[files]` rules, reports, policy paths |
| [`gate.sh`](../templates/gate.sh) | The gate: frozen installs, reports with exit status, compose files, migrate, `check`, `policy` |
| [`python/`](../templates/python/) | `ruff.toml` and `tests/ruff.toml` (ruff 0.17.6), `pyrightconfig.json` (pyright 1.1.414), `pyproject.toml` (the floor, pinned dev tools, pydoclint 0.12.0 and deptry 0.25.1 tables), `.python-version` |
| [`node/`](../templates/node/) | `.oxlintrc.json` and `slop-rules.mjs` (oxlint 1.95.0 `--type-aware`, oxlint-tsgolint 7.0.2009, TypeScript 7.0.2, `eslint-plugin-jsdoc` 65.5.7 on ESLint 10.16.0), `knip.json` (knip 6.49.0), `package.json` (pnpm 12.23.0, `engines.node`) |
| [`docker/`](../templates/docker/) | `Dockerfile.python` (uv 0.13.10), `Dockerfile.node` (pnpm), `.dockerignore`, `.hadolint.yaml` (hadolint 2.15.1) |

The oxlint config holds the correctness category; security sinks; promise misuse (`node:test`
registrations allowed); `no-explicit-any` and `no-unsafe-*` (warn on `client/`); `ban-ts-comment` with a
description; switch exhaustiveness; React hooks; keyboard and screen-reader `jsx-a11y` rules;
`import/no-cycle`; a browser-to-server import rule; `no-console`; and three local rules: focused tests and
Drizzle deletes or updates without `where`. Ruff selects `F E9 B PLE PLR0124 PLW0129 E722 BLE001 S110 ARG
RUF006 ASYNC RUF100 PGH003 PGH004 T20 LOG G TID251`, with `time.sleep` banned in tests. Fix a finding the
way [patterns that pass](patterns.md) shows.

Edit on adoption: the layer paths in the oxlint overrides; `no-console` off for the repository's own
logger module; `logger-objects` in `ruff.toml`; the Drizzle rules' `drizzleObjectName`, or both rules
removed where the Drizzle query builder is unused. Add `"noUnusedLocals": true` and `"noUnusedParameters":
true` to `tsconfig.json`. Left out on purpose: docstring and JSDoc presence rules, style and formatting
linters, complexity limits, repository-wide mutation or coverage gates, and network-dependent checks.
GPL-licensed tools run only out of process in CI (hadolint, shellcheck), never shipped with the skill.

## Package managers

- **Python: uv only.** `uv.lock` beside `pyproject.toml`, `requires-python = ">=3.14"`, lint tools as
  pinned dev dependencies run with `uv run --locked`. No `requirements*.txt`, Pipfile, Poetry, PDM,
  `setup.py` or conda files.
- **JavaScript: pnpm by default.** One `pnpm-lock.yaml` per install root, an exact `packageManager`, and
  `engines.node`; tools run with `pnpm exec`. **Bun** only when Bun is also the runtime (swap the two
  strings in `[files]`). Yarn is not an option. The checker itself stays on npm: npm ships with Node.
- **CI installs frozen:** `uv sync --locked`, `pnpm install --frozen-lockfile`, `bun install
  --frozen-lockfile`. A lockfile is generated or updated only in the gate commit and in update batches.
- Moving a repository to another manager is its own owner batch, never part of a behavior-neutral one.

## slop-check rules

| Check | Rule | Severity | Baselined |
| --- | --- | --- | --- |
| docs | `docs/refs`: a local link target, an undefined reference link, a prose path, or a code-span path that does not resolve. A code span is a path when it starts `./`, or its first segment exists in its folder, a folder above, or the root (so `bugfix/` and `release.md` are not) | error | yes |
| docs | `docs/history`: "previously … now", "used to <verb>" (not after a form of "be": "isn't used to"), a version heading (`## 1.2.0`), or a "Changelog" or "Release notes" heading over dated or versioned entries; outside `history_exclude` | error | yes |
| docs, comments | `*/history-ambiguous`: "no longer", "deprecated", "replaced by", round labels, "has been removed" | warning | no |
| docs, comments | `*/markers`: a `TODO`/`FIXME` with no tracker reference in its parentheses or clause | `[comments] markers` | yes |
| comments | `comments/history`: the `docs/history` patterns in a code comment | error | yes |
| comments | `comments/refs`: a comment names a path that resolves nowhere (its folder, a folder above, the root, or a unique tail) | error | yes |
| comments | `comments/suppression` and `comments/unexplained-suppression`: every inline suppression (`eslint-disable*`, `@ts-*`, `noqa`, `type: ignore`, `pyright:`, `# hadolint ignore=`, `# shellcheck disable=`, `gitleaks:allow`), and one with no reason or codes | error | yes |
| logs | `logs/dynamic-event`, `logs/secret-key`, `logs/contract` ([logging](logging.md)) | error | no |
| schema | `schema/*`: declared versus migrated tables and columns, revision graph, row identity ([data model](data-model.md)) | error | no |
| files | `files/forbidden`, `files/missing`, `files/required-line`, `files/denied-line`: the `[files]` lists | error | yes |

Fingerprints bind a finding to its content, never a line number: the sentence for history and
markers; the enclosing function, the directive and the silenced line for suppressions; the enclosing
function and the source line for tool findings.

`[files]` takes four lists. A glob with no `/` matches a file name anywhere; a leading `/` anchors it
at the root. `forbid` (with `!glob` exceptions), `need` (`[glob, name]`: the name in the file's folder or
one above), `require` and `deny` (`[glob, regex]`: per logical line, case-insensitive).

These are incomplete (exit 3), never a pass: a missing root or a required check with no declared input;
code outside every root; a missing, malformed or stale input (contract, catalog, report, baseline file);
a file the parsers cannot read; a Python older than 3.14; a run with `--only`; missing or mismatched
parsers; an internal error. Each check and each report stands alone: when one is incomplete, the others
still run and print their findings, and the run exits 3. Unknown config keys and options exit 2.

Fixture trees under a test root are test input: `[repo] fixtures` (default `["**/fixtures"]`) is not
scanned there, and each run names the folders it skipped. Globs: `dir/**` covers everything under
`dir`; `vendor/*/**` covers extracted packages and leaves `vendor/README.md` in scope.

## The baseline

One file per tool in `[baseline] dir`, sorted JSON lines; `slop-check.jsonl` must exist once written:

```json
{"tool":"ruff","rule":"E722","path":"app/mod.py","fingerprint":"f :: except:","message":"Do not use bare `except`","count":1,"reason":"..."}
```

- A finding beyond its row's count is `new`; a row with fewer findings than its count is `stale` and
  fails until the baseline shrinks. `check --shrink` lowers stale rows in the same run (a shrink needs no
  approval) and writes nothing on an incomplete run.
- **Moves:** after an edit to a baselined line, a new finding with the same tool, rule, path, named
  enclosing symbol and message as a stale row is reported `moved` and does not block. The baseline file
  never changes for a move; `baseline --write`, approved, re-keys it.
- `baseline --write` rewrites the files from a complete full run, keeping each `reason`. Never written:
  knip `unlisted`/`unresolved`, deptry `DEP001`, pyright `reportMissingImports`, and any gitleaks finding.

Reports come from `[baseline.reports.<tool>]`: `file`, optional `cwd` (the folder the tool ran in), and
optional `format` (the reader; default the tool's name): `ruff`, `oxlint`, `pyright`, `knip`, `deptry`,
`pydoclint`, `shellcheck` (`-f json1 -S warning`), or `sarif` (hadolint, gitleaks and any SARIF tool). A
monorepo declares one report per component under its own name. Beside each report sits `REPORT.exit`, the
tool's exit status: 0 must come with no findings and 1 with some. Anything else, a pyright run that
analyzed no files, or a finding in a file that is not in the tree or past its end, is incomplete.

## Policy comparison

`slop-check policy --base-policy-dir <dir>` compares the policy files with a read-only snapshot of the
protected copy, kept outside the tree: `git archive <gate commit> <policy paths> | tar -x -C <dir>`.

- Passes: removed rows, lower counts, `reason`-only edits, contract additions (reported for review),
  and a renamed file whose rows reappear unchanged at its one new path (reported `moved`).
- Weakening (exit 1): an added or grown row, a changed row `message`, a removed baseline file, any edit to
  a config, `cleanup.toml` or allowance file (in `pyproject.toml`, its lint tables, read with `tomllib`),
  a removed contract event or field, and any configuration a tool discovers on its own (`.oxlintrc.json`,
  `tsconfig*.json`, `knip.ts`, `ruff.toml`, `pyrightconfig.json`, `.hadolint.yaml`, `.shellcheckrc`,
  `.gitleaks.toml`, `pnpm-workspace.yaml`, `.npmrc`, `bunfig.toml`, `uv.toml`, and similar) that is not a
  declared policy path.
- Incomplete (exit 3): no snapshot, or a snapshot lacking `cleanup.toml` or one of its policy paths.

Accepting weakening takes the owner's signed approval.

## Adopting it in a repository

1. **Get the checker.** Use the skill's own `scripts/slop-check`, or vendor `scripts/` (without
   `node_modules`) into the repository, list it under `vendor_payloads` and in the linters' excludes,
   and refresh it whole, never edited in place. Run it once; if it prints an `npm ci` command, run that.
2. **Frame.** Copy the skill's `LICENSE` with anything you copy from it, then `cleanup.toml` and the
   template folders the repository's stacks need, and fill them in: every root, the frontend's entry
   points in `knip.json`, every schema file, and every config a tool reads as a policy path.
3. Add `.slop/reports/` to `.gitignore`; run `baseline --write` once and commit `.slop/baseline/`.
4. Put `test-audit`'s authoring gate in the agent instructions (`AGENTS.md`).
5. Copy `gate.sh`, delete the lines for tools the repository does not use, and run it as a required CI
   step on the branch merged with its target. It needs `SLOP_CHECK`, `SLOP_SNAPSHOT` and a disposable
   `DATABASE_URL`; its header shows a one-command PostgreSQL.

In a CI job table, `docs`, `comments` and `files` take the whole tree as input (`"*"`), so a deleted file
invalidates a cached pass; `logs` and `schema` take their roots, contract and migrations.

## Known limits

- A unique index that is partial, invalid or on an expression still counts as row identity.
- A rule weakened in a config reached only through `extends` is caught only if that file is a policy path.
- A symbolic link is never followed, so a symlinked baseline folder reads as empty.
- A bare file name in a code span (`` `CONTRIBUTING.md` ``) is not checked: link it or write `./CONTRIBUTING.md`.
- A move pairs on symbol and message, so swapping one finding for a like one in the same function reads as a move.
- A star query's projection (`SELECT 42, *`, `DISTINCT ON`) and a file merged into an existing one are
  approximate in the inventory and in rename matching.
- `package.json#knip` is not a recognized tool config; keep knip's settings in `knip.json`.
- Source folders named `venv`, `.venv`, `node_modules`, `.slop` or `__pycache__` are never scanned.
