#!/bin/sh
# Append one row to a TSV decision log, writing the header first if the log is empty.
#   log-decision.sh <log> <phase> <decision> <why> <evidence> <result>
# Tabs, newlines and carriage returns in a cell become spaces. A cell starting with =, +, - or @
# gets a leading ' so a spreadsheet shows it as text instead of running it as a formula.
set -eu
[ "$#" -eq 6 ] || { echo "usage: $0 <log> <phase> <decision> <why> <evidence> <result>" >&2; exit 2; }
log=$1; shift
mkdir -p -- "$(dirname -- "$log")"
# Append the header too: if the size check misreads an existing log, the cost is one extra line.
[ -s "$log" ] || printf 'ts\tphase\tdecision\twhy\tevidence\tresult\n' >>"$log"
clean() {
  v=$(printf '%s' "$1" | tr '\t\n\r' '   ')
  case $v in [=+@-]*) printf "'%s" "$v" ;; *) printf '%s' "$v" ;; esac
}
printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  "$(clean "$1")" "$(clean "$2")" "$(clean "$3")" "$(clean "$4")" "$(clean "$5")" >>"$log"
