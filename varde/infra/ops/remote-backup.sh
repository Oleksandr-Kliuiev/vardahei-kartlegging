#!/usr/bin/env bash
# Runs ON THE VPS (ssh -T host 'bash -s' < remote-backup.sh): a copy of the varde database before a deploy.
# Unix socket inside atlas-db-1; the Atlas env is never read or printed.
# Every command using -i has an explicit input file. The script itself arrives on stdin.
set -euo pipefail
umask 077
root="${BACKUP_ROOT:-/root}"
mkdir -p "$root"
W="$(mktemp -d "$root/deploy-$(date -u +%Y%m%d-%H%M%S)-XXXXXX")"
partial="$W/.dump.partial"
cleanup() {
  rm -f "$partial" "$partial.age"
  rmdir "$W" 2>/dev/null || true
}
trap cleanup EXIT
docker exec atlas-db-1 sh -c 'pg_dump -U "${POSTGRES_USER:-postgres}" -d varde -Fc' > "$partial"
test -s "$partial"
# Read all data blocks with the server's own pg_restore. Listing the TOC misses truncated data.
docker exec -i atlas-db-1 pg_restore --exit-on-error --file=/dev/null < "$partial"
keys="${VARDE_BACKUP_RECIPIENTS:-/etc/varde/recipients.txt}"
file="$W/varde-pre.dump"
[ -f "$keys" ] && [ -r "$keys" ] || { echo 'Missing age recipients file' >&2; exit 1; }
if [ "$(cat "$keys")" = '# age recipients: pending (backup deferred 13.10)' ]; then
  # Bootstrap installs a comment-only placeholder until the three holders are ready.
  echo "WARN: age recipients pending, this deploy copy is unencrypted" >&2
  mv "$partial" "$file"
else
  [ "$(grep -E '^age1[0-9a-z]{58}$' "$keys" | LC_ALL=C sort -u | wc -l)" -ge 3 ] || {
    echo 'Three distinct age recipients required' >&2; exit 1;
  }
  file="$file.age"
  docker run --rm --pull=never --network=none -i -v "$keys:/recipients:ro" \
    "varde-backup:${VARDE_BACKUP_TAG:-pg17-1}" age -R /recipients < "$partial" > "$partial.age"
  test -s "$partial.age"
  rm -f "$partial"
  mv "$partial.age" "$file"
fi
sha256sum "$file" | cut -c1-16
ls -l "$file"
q() { docker exec atlas-db-1 sh -c "exec psql -X -U \"\${POSTGRES_USER:-postgres}\" -d varde -tAc \"$1\""; }
responses="$(q 'select count(*) from response')"
snapshots="$(q 'select count(*) from aggregate_snapshot')"
echo "responses: $responses"
echo "snapshots: $snapshots"
echo "dir: $W"
