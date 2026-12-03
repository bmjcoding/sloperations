#!/bin/sh
# Run the doc-cards unit and CLI compilation tests on Node >= 24.
set -eu
here=$(CDPATH='' cd -P -- "$(dirname -- "$0")" && pwd -P)
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)' \
  || { echo "needs Node >= 24" >&2; exit 2; }
echo "== node $(node -v) ($(command -v node))"
exec node --test "$here/tests/"*.test.mjs "$@"
