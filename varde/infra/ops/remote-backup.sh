#!/usr/bin/env bash
# Runs ON THE VPS (ssh -T host 'bash -s' < remote-backup.sh): a copy of the varde database before a deploy,
# then the old copies go (IMPROVEMENT-PLAN 0.6; opening and restoring a copy: infra/README.md §3.1).
# - pg_dump goes straight into age, to every key of /etc/varde/recipients.txt (the keys of the nightly backup,
#   README §9.1): no plain copy is ever written to disk, and only a holder of one of those private keys can open
#   it. The sha256 printed is that of the plain dump: whoever decrypts the copy checks against it.
# - After a good copy the newest three /root/deploy-* stay, none older than 7 days. Any other one goes, but only
#   when the directory holds nothing but one copy file (varde-pre.dump.age, or varde-pre.dump from before 0.6).
# A failed run leaves nothing behind. Unix socket inside atlas-db-1; the Atlas env is never read or printed.
# The work is one function, called on the last line: bash reads all of this from stdin before anything runs, so
# neither a child process that moves stdin nor a cut connection changes what runs. No `docker exec -i` all the
# same: it would read stdin.
set -euo pipefail
umask 077
export LC_ALL=C
ROOT="${BACKUP_ROOT:-/root}"
RECIPIENTS="${VARDE_RECIPIENTS:-/etc/varde/recipients.txt}"
KEEP=3
KEEP_DAYS=7
EMPTY_SHA256=e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
T=""
W=""
sum_pid=""
created=0
made=0

die() {
  echo "ERROR: $*" >&2
  exit 1
}
# shellcheck disable=SC2329  # the EXIT trap calls it
finish() {
  local rc=$?
  if [ -n "$sum_pid" ]; then kill "$sum_pid" 2> /dev/null || true; fi
  if [ -n "$T" ]; then rm -rf -- "$T"; fi
  # An unfinished copy must not count as one when a later run keeps the newest three.
  if [ "$created" = 1 ] && [ "$made" != 1 ]; then rm -rf -- "$W"; fi
  exit "$rc"
}
q() { docker exec atlas-db-1 sh -c "exec psql -X -U \"\${POSTGRES_USER:-postgres}\" -d varde -tAc \"$1\""; }
# stamp <epoch>: UTC as in the directory names (GNU date on the VPS, BSD date where the tests run on a Mac).
stamp() { date -u -d "@$1" +%Y%m%d-%H%M 2> /dev/null || date -u -r "$1" +%Y%m%d-%H%M; }
# copy_file <dir>: the name of its only entry, when that entry is a copy file.
copy_file() {
  local f
  f="$(ls -A -- "$1")" || return 1
  case "$f" in
    varde-pre.dump.age | varde-pre.dump) if [ -f "$1/$f" ] && [ ! -L "$1/$f" ]; then echo "$f"; else return 1; fi ;;
    *) return 1 ;;
  esac
}
# prune: newest first, a copy stays while fewer than KEEP stay and it is not older than KEEP_DAYS days; the copy
# just made always stays. Only after a good copy, and it never fails the run: the copy is made by now.
prune() {
  local all cutoff d f i kept=0 name old why
  cutoff="$(stamp $(($(date -u +%s) - KEEP_DAYS * 86400)))" || return 1
  [ -n "$cutoff" ] || return 1
  all=("$ROOT"/deploy-2*)
  for ((i = ${#all[@]} - 1; i >= 0; i--)); do
    d="${all[i]}"
    name="${d##*/}"
    case "$name" in deploy-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9]) ;; *) continue ;; esac
    if [ ! -d "$d" ] || [ -L "$d" ]; then continue; fi
    old=0
    if [[ "${name#deploy-}" < "$cutoff" ]]; then old=1; fi
    if [ "$d" = "$W" ] || { [ "$kept" -lt "$KEEP" ] && [ "$old" = 0 ]; }; then
      kept=$((kept + 1))
      continue
    fi
    if [ "$old" = 1 ]; then why="older than $KEEP_DAYS days"; else why="more than $KEEP copies"; fi
    if ! f="$(copy_file "$d")"; then
      echo "copy $name stays ($why): not just one copy file in it"
      continue
    fi
    if rm -f -- "$d/$f" && rmdir -- "$d"; then echo "copy $name removed ($why)"; else echo "WARNING: copy $name was not removed"; fi
  done
}

main() {
  # Nothing is written before these checks pass (the rules of check_recipients in infra/backup/backup.sh).
  command -v age > /dev/null || die "age is not installed on this host: apt-get install age (infra/README.md §1)"
  [ -r "$RECIPIENTS" ] || die "$RECIPIENTS is not readable"
  if grep -qE '^age1pq1' "$RECIPIENTS"; then die "$RECIPIENTS has a post-quantum key (age1pq1...); the copies take X25519 keys (infra/README.md §9.1)"; fi
  n="$(grep -cE '^age1[0-9a-z]{58}$' "$RECIPIENTS" || true)"
  [ "$n" -ge 3 ] 2> /dev/null || die "$RECIPIENTS has ${n:-no} age keys, 3 needed (ADR-016: Oleksandr, Asbjørn, Bjarte)"
  # Counted, not tested: a grep that fails (exit 2) must not pass for "no such line".
  other="$(grep -cvE -e '^#' -e '^age1[0-9a-z]{58}$' -e '^$' "$RECIPIENTS" || true)"
  [ "$other" = 0 ] || die "$RECIPIENTS has a line that is not an age key"
  W="$ROOT/deploy-$(date -u +%Y%m%d-%H%M)"
  [ ! -e "$W" ] || die "$W exists already (one copy a minute): run again in a minute"

  trap finish EXIT
  trap 'exit 129' HUP
  trap 'exit 130' INT
  trap 'exit 143' TERM
  T="$(mktemp -d)"
  mkdir -m 0700 "$W"
  created=1
  # The plain stream passes a FIFO to sha256sum on its way into age: hashed, never stored.
  mkfifo "$T/plain"
  sha256sum < "$T/plain" > "$T/sum" &
  sum_pid=$!
  docker exec atlas-db-1 sh -c 'pg_dump -U "${POSTGRES_USER:-postgres}" -d varde -Fc' |
    tee "$T/plain" | age -R "$RECIPIENTS" -o "$W/varde-pre.dump.age"
  wait "$sum_pid"
  sum_pid=""
  sum="$(cut -c1-64 "$T/sum")"
  [ "$sum" != "$EMPTY_SHA256" ] || die "pg_dump wrote nothing"
  chmod 0600 "$W/varde-pre.dump.age"
  [ "$(head -n 1 "$W/varde-pre.dump.age")" = age-encryption.org/v1 ] || die "the copy is not an age file"
  # One X25519 stanza (two lines) per key; the rest of the header: the version, maybe a grease stanza, the MAC.
  [ "$(head -n $((2 * n + 8)) "$W/varde-pre.dump.age" | grep -ac '^-> X25519 ')" = "$n" ] || die "the copy is not encrypted to all $n keys"
  made=1

  echo "sha256 of the dump before age: ${sum:0:16}"
  # shellcheck disable=SC2012
  ls -la "$W" | tail -1
  echo "age: $n keys of $RECIPIENTS"
  echo "responses: $(q 'select count(*) from response')"
  echo "snapshots: $(q 'select count(*) from aggregate_snapshot')"
  echo "dir: $W"
  prune || echo "WARNING: old copies were not pruned; the new copy is made"
}

main "$@"; exit
