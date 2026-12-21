#!/usr/bin/env bash
# Validate the latest export before touching the target. Never quietly fall back to an older copy.
set -euo pipefail
umask 077
dir="${1:?missing ledger directory}"
key="${2:?missing age identity}"
out="${3:?missing private work directory}"
newest="$(find "$dir" -maxdepth 1 -type f -name '*.tar.age' | LC_ALL=C sort | tail -1)"
[ -n "$newest" ] && [ -s "$newest" ] || { echo 'FAIL: no complete ledger export' >&2; exit 1; }
mkdir -m 0700 "$out"
tables=(deletion_request deletion_tombstone participant_tombstone)
age -d -i "$key" "$newest" | tar -C "$out" --no-same-owner --no-same-permissions -xf - \
  ./deletion_request.csv ./deletion_tombstone.csv ./participant_tombstone.csv
for t in "${tables[@]}"; do
  f="$out/$t.csv"
  [ -f "$f" ] && [ -s "$f" ] && [ ! -L "$f" ] || { echo "FAIL: missing $t.csv" >&2; exit 1; }
done
basename "$newest"
