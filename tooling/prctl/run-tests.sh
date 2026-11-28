#!/bin/sh
# Run the prctl suite, fault probes included, on every Python 3.14 or later found.
set -u
here=$(CDPATH='' cd -P -- "$(dirname -- "$0")" && pwd -P)
status=0
ran=0
seen=
for py in python3 python3.14 python3.15 python3.16; do
  exe=$(command -v "$py" 2>/dev/null) || continue
  real=$("$exe" -c 'import os, sys; print(os.path.realpath(sys.executable))' 2>/dev/null) || continue
  case " $seen " in *" $real "*) continue ;; esac
  seen="$seen $real"
  "$exe" -c 'import sys; sys.exit(sys.version_info < (3, 14))' || continue
  echo "== $("$exe" --version 2>&1) ($exe)"
  (cd "$here/tests" && "$exe" -B -m unittest discover -s . -t . "$@") || status=1
  ran=$((ran + 1))
done
[ "$ran" -gt 0 ] || { echo "no Python >= 3.14 found" >&2; exit 2; }
exit $status
