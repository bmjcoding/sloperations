# Agent navigability

An agent finds code by name search and by reading interfaces. Each rule below cuts the files it
opens or the tokens it reads before it reaches the right line.

- **Searchable domain names.** Name files, folders and exported symbols with glossary terms. Split
  generic names such as `utils`, `helpers`, `common` or `misc` by concept so domain searches hit
  them directly and paths do not collide across packages.
- **Self-contained interfaces.** State each module's purpose, inputs, invariants and failure modes
  in concrete types and a short doc comment so an agent stops before the body. If a caller must
  read the body to avoid a side effect, ordering rule or error, fix the interface or types.
- **One layout everywhere.** Give every package the same folder names for the same roles. Mirror
  source names in test filenames using one layout, beside source or in a parallel test tree, so an
  agent derives paths without searching.
- **Static links.** Prefer direct static imports and one explicit registry over string lookups,
  reflection, convention-based discovery, chained re-exports or symbol renames on import. When
  dispatch must be dynamic, list every target in one table with a comment naming the dispatcher.
- **Keep non-source out of search.** Put build, generated and vendored files outside source roots;
  ignore untracked output in `.gitignore` and committed non-source in `.ignore` so `rg` skips it.
  Commit a generated file only when a build or reviewer needs it, head it with its generating
  command, and mark it `linguist-generated` in `.gitattributes` so GitHub collapses its diffs.
- **One concept per file.** Split a file when it mixes unrelated concepts, not at a line count and
  not by breaking a deep module into pass-throughs, so an agent does not read unrelated code.
- **Point in agent instructions; do not restate.** Limit the repository's agent instructions file,
  such as `AGENTS.md` or `CLAUDE.md`, to commands, the glossary path, links to colocated package
  docs and rules no tool enforces. [Gloaguen et al., 2026](https://arxiv.org/abs/2602.11988v3)
  found context files raised average cost over 20% from extra steps and reasoning without
  statistically improving success, and overviews did not speed up finding files. Add a nested
  agent instructions file only where a package's rules differ.
- **Named commands for routine checks.** Expose build, full and targeted test, lint and the
  aggregate check as named scripts so an agent runs one command instead of reading configuration.
- **Name the cause and fix in errors.** Make validation, runtime and check failures name the
  offending input or path and the expected invariant or fix. Keep the message literal and distinct
  so `rg` lands on the failing line in one search.

To verify a change, run the caller's `rg` queries before and after and confirm the target surfaces
without non-source or generic-file noise. For layout or instructions changes, test several real
tasks in fresh sessions; keep the change only if success holds and tokens fall, or it opens fewer
files without raising tokens.
