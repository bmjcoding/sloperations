#!/bin/sh
# Run the test-audit CLI suite once, on the default Python (TEST_AUDIT_PYTHON, else python3.15, else python3).
# The floor is 3.14: a CI floor job sets TEST_AUDIT_PYTHON to a 3.14 interpreter.
set -u
here=$(CDPATH='' cd -P -- "$(dirname -- "$0")" && pwd -P)
py=${TEST_AUDIT_PYTHON:-$(command -v python3.15 || command -v python3)}
"$py" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 14) else 1)' 2>/dev/null \
  || { echo "needs Python >= 3.14 (set TEST_AUDIT_PYTHON)" >&2; exit 2; }
echo "== $("$py" --version 2>&1) ($py)"
exec "$py" -B -m unittest discover -s "$here/tests" -t "$here/tests" "$@"
