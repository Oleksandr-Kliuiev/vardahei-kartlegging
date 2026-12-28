#!/usr/bin/env bash
# Runs ON THE VPS (ssh -T host 'bash -s' < remote-backup.sh): a copy of the varde database before a deploy,
# then the old copies go (IMPROVEMENT-PLAN 0.6; opening and restoring a copy: infra/README.md §3.1).
# - The dump is read back whole by the server's own pg_restore, then encrypted with age to every key of
#   /etc/varde/recipients.txt (the keys of the nightly backup, README §9.1). The plain file lives only between
#   those two steps, in the 0700 directory of this copy. The sha256 printed is that of the plain dump: whoever
#   decrypts the copy checks against it.
# - Until the three key holders are ready, bootstrap's placeholder stands in recipients.txt: the copy is then
#   plain (0600) and the script says so. Anything else than the placeholder or three good keys stops the deploy.
# - After a good copy the newest three /root/deploy-* stay, none older than 7 days. Any other one goes, but only
#   when the directory holds nothing but one copy file, or what a killed run left.
# A failed run leaves nothing behind. Unix socket inside atlas-db-1; the Atlas env is never read or printed.
# The work is one function, called on the last line: bash reads all of this from stdin before anything runs, so
# a cut connection changes nothing in what runs. Every command using -i has an explicit input file.
set -euo pipefail
umask 077
export LC_ALL=C
ROOT="${BACKUP_ROOT:-/root}"
RECIPIENTS="${VARDE_BACKUP_RECIPIENTS:-/etc/varde/recipients.txt}"
IMAGE="varde-backup:${VARDE_BACKUP_TAG:-pg17-1}"
PLACEHOLDER='# age recipients: pending (backup deferred 13.10)'
KEEP=3
KEEP_DAYS=7
W=""
made=0

die() {
  echo "ERROR: $*" >&2
  exit 1
}
# shellcheck disable=SC2329  # the EXIT trap calls it
finish() {
  local rc=$?
  # An unfinished copy must not count as one when a later run keeps the newest three.
  if [ -n "$W" ] && [ "$made" != 1 ]; then rm -rf -- "$W"; fi
  exit "$rc"
}
q() { docker exec atlas-db-1 sh -c "exec psql -X -U \"\${POSTGRES_USER:-postgres}\" -d varde -tAc \"$1\""; }
# stamp <epoch>: UTC as in the directory names (GNU date on the VPS, BSD date where the tests run on a Mac).
stamp() { date -u -d "@$1" +%Y%m%d-%H%M 2> /dev/null || date -u -r "$1" +%Y%m%d-%H%M; }
# kind <dir>: `copy` when its only entry is a copy file, `unfinished` when it holds only what a killed run left (or
# nothing: killed right after mktemp, or between the two steps of a removal).
kind() {
  local f all
  all="$(ls -A -- "$1")" || return 1
  if [ -z "$all" ]; then echo unfinished; return; fi
  while IFS= read -r f; do
    if [ ! -f "$1/$f" ] || [ -L "$1/$f" ]; then return 1; fi
  done <<< "$all"
  case "$all" in
    varde-pre.dump.age | varde-pre.dump) if [ -s "$1/$all" ]; then echo copy; else return 1; fi ;;
    .dump.partial | .dump.partial.age | .dump.partial$'\n'.dump.partial.age) echo unfinished ;;
    *) return 1 ;;
  esac
}
# prune: newest first, a copy stays while fewer than KEEP stay and it is not older than KEEP_DAYS days; the copy
# just made always stays. Only a directory with a copy in it counts towards the KEEP. Only after a good copy, and it
# never fails the run: the copy is made by now.
prune() {
  local all cutoff yesterday d i what kept=0 name at why
  # deploy-<UTC to the minute> before 21.12, deploy-<UTC to the second>-<six characters> since.
  local shape='^deploy-([0-9]{8}-[0-9]{4})([0-9]{2}-[A-Za-z0-9]{6})?$'
  cutoff="$(stamp $(($(date -u +%s) - KEEP_DAYS * 86400)))" || return 1
  yesterday="$(stamp $(($(date -u +%s) - 86400)))" || return 1
  [ -n "$cutoff" ] && [ -n "$yesterday" ] || return 1
  all=("$ROOT"/deploy-2*)
  for ((i = ${#all[@]} - 1; i >= 0; i--)); do
    d="${all[i]}"
    name="${d##*/}"
    [[ "$name" =~ $shape ]] || continue
    at="${BASH_REMATCH[1]}"
    if [ ! -d "$d" ] || [ -L "$d" ]; then continue; fi
    what="$(kind "$d")" || what=other
    if [ "$what" = unfinished ]; then
      # Only after a day: another run may be making its copy right now.
      if [[ "$at" < "$yesterday" ]]; then
        if rm -f -- "$d/.dump.partial" "$d/.dump.partial.age" && rmdir -- "$d"; then echo "unfinished copy $name removed"; else echo "WARNING: unfinished copy $name was not removed"; fi
      fi
      continue
    fi
    if [ "$what" = other ]; then
      if [[ "$at" < "$cutoff" ]]; then echo "copy $name stays (older than $KEEP_DAYS days): not just one copy file in it"; fi
      continue
    fi
    why=""
    if [[ "$at" < "$cutoff" ]]; then why="older than $KEEP_DAYS days"; elif [ "$kept" -ge "$KEEP" ]; then why="more than $KEEP copies"; fi
    if [ "$d" = "$W" ] || [ -z "$why" ]; then
      kept=$((kept + 1))
      continue
    fi
    if rm -f -- "$d/varde-pre.dump.age" "$d/varde-pre.dump" && rmdir -- "$d"; then echo "copy $name removed ($why)"; else echo "WARNING: copy $name was not removed"; fi
  done
}

main() {
  local n=0 lines=0 other partial file responses snapshots
  # Nothing is written before these checks pass (the rules of check_recipients in infra/backup/backup.sh).
  if [ ! -f "$RECIPIENTS" ] || [ ! -r "$RECIPIENTS" ]; then die "$RECIPIENTS is missing or not readable"; fi
  if [ "$(cat "$RECIPIENTS")" = "$PLACEHOLDER" ]; then
    echo "WARN: age recipients pending, this deploy copy is unencrypted" >&2
  else
    if grep -qE '^age1pq1' "$RECIPIENTS"; then die "$RECIPIENTS has a post-quantum key (age1pq1...); the copies take X25519 keys (infra/README.md §9.1)"; fi
    # Counted, not tested: a grep that fails (exit 2) must not pass for "no such line".
    other="$(grep -cvE -e '^#' -e '^age1[0-9a-z]{58}$' -e '^$' "$RECIPIENTS" || true)"
    [ "$other" = 0 ] || die "$RECIPIENTS has a line that is not an age key"
    lines="$(grep -cE '^age1[0-9a-z]{58}$' "$RECIPIENTS" || true)"
    n="$({ grep -E '^age1[0-9a-z]{58}$' "$RECIPIENTS" || true; } | sort -u | wc -l | tr -d ' ')"
    [ "$n" -ge 3 ] || die "$RECIPIENTS has $n age keys, 3 needed (ADR-016: Oleksandr, Asbjørn, Bjarte)"
    # Here and not after the dump: without the image no plain file ever reaches the disk.
    docker image inspect "$IMAGE" > /dev/null 2>&1 || die "image $IMAGE is not on this host (infra/README.md §5.2)"
  fi

  trap finish EXIT
  trap 'exit 129' HUP
  trap 'exit 130' INT
  trap 'exit 143' TERM
  mkdir -p "$ROOT"
  W="$(mktemp -d "$ROOT/deploy-$(date -u +%Y%m%d-%H%M%S)-XXXXXX")"
  partial="$W/.dump.partial"
  docker exec atlas-db-1 sh -c 'pg_dump -U "${POSTGRES_USER:-postgres}" -d varde -Fc' > "$partial"
  [ -s "$partial" ] || die "pg_dump wrote nothing"
  # Read all data blocks. Listing the TOC misses truncated data.
  docker exec -i atlas-db-1 pg_restore --exit-on-error --file=/dev/null < "$partial"
  echo "sha256 of the dump: $(sha256sum "$partial" | cut -c1-16)"
  file="$W/varde-pre.dump"
  if [ "$n" -gt 0 ]; then
    file="$file.age"
    docker run --rm --pull=never --network=none -i -v "$RECIPIENTS:/recipients:ro" \
      "$IMAGE" age -R /recipients < "$partial" > "$partial.age"
    [ "$(head -n 1 "$partial.age")" = age-encryption.org/v1 ] || die "the copy is not an age file"
    # One X25519 stanza (two lines) per key line; the rest of the header: the version, maybe a grease stanza, the MAC.
    [ "$(head -n $((2 * lines + 8)) "$partial.age" | grep -ac '^-> X25519 ')" = "$lines" ] || die "the copy is not encrypted to all $lines keys"
    rm -f -- "$partial"
    mv -- "$partial.age" "$file"
    echo "age: $n keys of $RECIPIENTS"
  else
    mv -- "$partial" "$file"
  fi
  made=1

  ls -l "$file"
  responses="$(q 'select count(*) from response')"
  snapshots="$(q 'select count(*) from aggregate_snapshot')"
  echo "responses: $responses"
  echo "snapshots: $snapshots"
  prune || echo "WARNING: old copies were not pruned; the new copy is made"
  echo "dir: $W"
}

main "$@"; exit
