#!/bin/sh
# Print the first ticket on a local decision map's frontier: the lowest-numbered NN-<slug>.md file
# whose header says "Status: open", not "Type: slice", and whose "Blocked by:" numbers all name files
# with "Status: resolved" or "Status: dropped"; "Blocked by: None" is required when nothing blocks it.
# The header ends at the first "## " heading or fence.
#   frontier.sh <issues-dir>    exits 1 and prints nothing when no ticket is takeable
set -eu
[ "$#" -eq 1 ] || { echo "usage: $0 <issues-dir>" >&2; exit 2; }
cd -- "$1" || exit 2
header() { sed '/^## /q; /^```/q' "$1"; }
for f in [0-9]*.md; do
  [ -f "$f" ] || continue
  h=$(header "$f")
  printf '%s\n' "$h" | grep -q '^Status: open$' || continue
  printf '%s\n' "$h" | grep -q '^Type: slice$' && continue
  raw=$(printf '%s\n' "$h" | sed -n '/^Blocked by:/{s/^Blocked by:[[:space:]]*//;s/[[:space:]]*$//;p;}')
  case $raw in '') continue ;; None) echo "$f"; exit 0 ;; esac
  ok=0
  for n in $(printf '%s\n' "$raw" | tr ',' ' '); do
    case $n in *[!0-9]*) ok=0; break ;; ?) n=0$n ;; esac
    ok=0
    for b in "$n"-*.md; do
      [ -f "$b" ] || continue
      header "$b" | grep -Eq '^Status: (resolved|dropped)$' && { ok=1; break; }
    done
    [ "$ok" = 1 ] || break
  done
  [ "$ok" = 1 ] && { echo "$f"; exit 0; }
done
exit 1
