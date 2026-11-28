# Offline tools

Run a scanner only if installed, with local rules and data. Never install, update or switch a tool
to an online mode during an audit. Run each applicable command separately, capturing exit code and
stderr; skip any mode that cannot enforce phase 1 scope or exclusions, and record a gap:

```sh
: "${target:?approved scope path}"; out=$(mktemp -d) || exit 1
semgrep scan --config "${rules:?local rules path}" --metrics=off --disable-version-check \
  --json --output "$out/semgrep.json" "$target" 2>"$out/semgrep.err"
gitleaks dir "$target" --redact --exit-code 3 --no-banner \
  --report-format json --report-path "$out/gitleaks.json" 2>"$out/gitleaks.err"
repo=$(git -C "$target" rev-parse --show-toplevel) && rel=$(git -C "$target" rev-parse --show-prefix) &&
  case "$rel" in *[[:space:]]*) false;; esac && GIT_NO_LAZY_FETCH=1 gitleaks git "$repo" \
  --log-opts="--no-textconv --full-history --all -- :(literal)${rel:-.}" --redact --exit-code 3 \
  --no-banner --report-format json --report-path "$out/gitleaks-history.json" 2>"$out/gitleaks-history.err"
OSV_SCANNER_LOCAL_DB_CACHE_DIRECTORY="${osvdb:?local OSV cache}" osv-scanner scan source \
  --offline -r --format json --output-file "$out/osv.json" "$target" 2>"$out/osv.err"
zizmor --offline --format json "$target" >"$out/zizmor.json" 2>"$out/zizmor.err"
```

| Tool | Exit codes | Also a gap |
| --- | --- | --- |
| Semgrep CE | 0 finished, findings in JSON; other is error | no local rules; `errors` |
| Gitleaks | 0 none, 3 leaks, 1 error, 126 bad flag | `0 commits scanned`; partial or shallow clone; git error; space in path |
| OSV-Scanner | 0 none, 1 found, 128 no packages, 127 error | ecosystem with no database |
| zizmor | 0 none, 11 to 14 by severity, 3 no inputs collected, 1 or 2 error | online audits; stderr skips, scan per file to name gaps |

Record one row per tool: `--version`, rules or provisioned data date, scanned paths, exit code and
stderr warnings; any missing tool, rules, database, `127` or unrecognized status is a gap row.
Record target configs, ignores and inline suppressions: `.gitleaks.toml`, `.gitleaksignore`,
`.semgrepignore`, `osv-scanner.toml` and `zizmor.yml`. Audit them; unresolved coverage is a gap.

- **Semgrep.** `$rules` is a local file or folder; registry configs such as `auto` are online.
- **Gitleaks.** `GIT_NO_LAZY_FETCH=1` blocks lazy fetches; run history with egress denied. Swap
  `--all` for a named range if scoped; record a gap if `$rel` cannot pass as one literal path.
- **OSV-Scanner.** `$osvdb` holds `osv-scalibr/<ecosystem>/all.zip`; verify applicable archives and
  record the provisioned snapshot date, since copying changes mtime. `--offline` skips transitive
  resolution, so a manifest without a lockfile is a gap. Report reachable advisories by advisory ID.

## Secret evidence

Project scanner JSON to rule, path, line, commit and coverage diagnostics, then delete raw outputs
on success or error; never retain Gitleaks `Message`, zizmor `concrete.*` or source lines. Quote
secrets as `<REDACTED>` and verify no value appears in any report, ledger or retained file.
