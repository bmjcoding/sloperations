#!/bin/sh
# Run the slop-check suite once: Node >= 24 and Python >= 3.14 are the floors; the default Python is
# SLOP_CHECK_PYTHON, else python3.15, else python3. A CI floor job sets SLOP_CHECK_PYTHON to a 3.14 interpreter.
set -u
here=$(CDPATH='' cd -P -- "$(dirname -- "$0")" && pwd -P)
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)' 2>/dev/null \
  || { echo "needs Node >= 24 on PATH" >&2; exit 2; }
py=${SLOP_CHECK_PYTHON:-$(command -v python3.15 || command -v python3)}
"$py" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 14) else 1)' 2>/dev/null \
  || { echo "needs Python >= 3.14 (set SLOP_CHECK_PYTHON)" >&2; exit 2; }
scripts="$here/../../skills/slop-cleanup/scripts"
[ -d "$scripts/node_modules/oxc-parser" ] || (cd "$scripts" && npm ci --no-audit --no-fund) || exit 2
echo "== node $(node --version), $("$py" --version 2>&1)"
SLOP_CHECK_PYTHON=$py exec node --test "$@" "$here"/tests/*.test.mjs
