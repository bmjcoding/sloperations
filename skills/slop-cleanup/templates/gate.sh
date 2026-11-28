#!/bin/sh
# The cleanup gate: frozen installs, fresh tool reports with their exit status, a migrated disposable database,
# then slop-check check and policy. Exits non-zero when any required step fails. Copy it into the repository, delete
# the lines for tools it does not use, and run it from the repository root. Nothing here fetches at check time: the
# installs use the lockfiles, and every tool runs from them.
#   SLOP_CHECK     the slop-check launcher (the skill's, or the vendored copy's)
#   SLOP_SNAPSHOT  the protected policy snapshot, outside this tree (git archive <gate commit> <policy paths> | tar -x -C ...)
#   DATABASE_URL   a disposable PostgreSQL, for example:
#     docker run -d --rm --name slop-pg -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1:54329:5432 postgres:19.0
#     DATABASE_URL=postgresql://postgres@127.0.0.1:54329/postgres
#   or with the server binaries: D=$(mktemp -d); initdb -D "$D" -U postgres -A trust && pg_ctl -D "$D" -o "-k $D -c listen_addresses=''" -w start
#     DATABASE_URL="postgresql://postgres@/postgres?host=$D"
set -u
S=${SLOP_CHECK:?set SLOP_CHECK to the slop-check launcher}
SNAPSHOT=${SLOP_SNAPSHOT:?set SLOP_SNAPSHOT to the protected policy snapshot}
: "${DATABASE_URL:?set DATABASE_URL to a disposable PostgreSQL}"
R=.slop/reports
step() { "$@" || { echo "gate: failed: $*" >&2; exit 1; }; }
report() { out=$1; shift; "$@" > "$R/$out"; echo $? > "$R/$out.exit"; }   # the tool's own status is evidence, not a gate failure
rm -rf "$R" && mkdir -p "$R"

# 1. Frozen installs: a lockfile that does not match its manifest fails here, before any report.
step uv sync --locked
step sh -c 'cd frontend && pnpm install --frozen-lockfile'                # Bun: bun install --frozen-lockfile

# 2. Reports, from the locked installs.
report ruff.json uv run --locked ruff check --output-format json .
report pyright.json uv run --locked pyright --outputjson --pythonpath .venv/bin/python
report pydoclint.txt sh -c 'uv run --locked pydoclint app 2>&1'            # pydoclint reports on stderr
report deptry.json sh -c "uv run --locked deptry . --json-output $R/deptry.json.tmp > /dev/null; s=\$?; cat $R/deptry.json.tmp; exit \$s"
report oxlint.json sh -c 'cd frontend && pnpm exec oxlint --type-aware --report-unused-disable-directives-severity=error -f json src'
report knip.json sh -c 'cd frontend && pnpm exec knip --reporter json'
report hadolint.sarif sh -c 'find . -name "Dockerfile*" -not -path "./node_modules/*" -not -path "./.git/*" | xargs hadolint --format sarif'
report shellcheck.json sh -c 'git ls-files "*.sh" | xargs shellcheck -f json1 -S warning'
report gitleaks.sarif gitleaks dir . --no-banner --redact --report-format sarif --report-path /dev/stdout --exit-code 1

# 3. Compose files parse, with no daemon and no network.
for f in compose.yaml compose.yml docker-compose.yaml docker-compose.yml; do
  [ -f "$f" ] && step docker compose -f "$f" config --quiet --no-interpolate
done

# 4. Migrate the disposable database, then check and compare policy. Both run; either failing fails the gate.
step uv run --locked alembic upgrade heads                                 # Drizzle: pnpm exec drizzle-kit migrate
"$S" check --root . --catalog-command "psql -X -At -v ON_ERROR_STOP=1 $DATABASE_URL"; c=$?
"$S" policy --root . --base-policy-dir "$SNAPSHOT"; p=$?
[ "$c" -eq 0 ] && [ "$p" -eq 0 ] || { echo "gate: slop-check check exited $c, policy exited $p" >&2; [ "$c" -ne 0 ] && exit "$c"; exit "$p"; }
echo "gate: pass"
