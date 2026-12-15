#!/usr/bin/env bash
# shellcheck disable=SC2015,SC2012  # `check && ok || bad`: ok never fails; ls reads the test's own directories
# remote-backup.sh without a VPS (IMPROVEMENT-PLAN 0.6): fed to `bash -s` on stdin as deploy.sh does, with stub
# `docker` (pg_dump prints a synthetic dump) and stub `age` (an age-like header, then the input in base64: the
# real encryption runs in infra/backup/test/roundtrip.sh). Checked: only the encrypted copy is ever on disk, a
# failed or refused run leaves nothing, and after a good copy the newest three young copies stay.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SCRIPT="$(cd "$HERE/.." && pwd)/remote-backup.sh"
T="$(mktemp -d)"
trap 'chmod -R u+w "$T" 2> /dev/null; rm -rf "$T"' EXIT
FAILS=0
ok() { echo "ok   $1"; }
bad() {
  echo "FAIL $1"
  FAILS=$((FAILS + 1))
}

mkdir -p "$T/bin" "$T/noage"
DUMP='PGDMP synthetic dump of the test'
cat > "$T/bin/docker" << 'STUB'
#!/usr/bin/env bash
echo "docker $*" >> "$STUB_LOG"
# `docker exec -i` reads stdin, and under `bash -s` that is the rest of the script.
case " $* " in *" -i "*) cat > /dev/null ;; esac
case "$*" in
  "exec atlas-db-1 sh -c pg_dump"*)
    [ "${STUB_DUMP_FAIL:-0}" = 1 ] && { echo "pg_dump: error: connection to server failed" >&2; exit 1; }
    [ "${STUB_DUMP_EMPTY:-0}" = 1 ] || printf '%s\n' "$STUB_DUMP" ;;
  "exec atlas-db-1 sh -c exec psql"*) echo 3 ;;
  *) echo "docker stub: unexpected $*" >&2; exit 2 ;;
esac
STUB
cat > "$T/bin/age" << 'STUB'
#!/usr/bin/env bash
# age -R <recipients> -o <out>: a header like age's (one X25519 stanza per key), then the input in base64
echo "age $*" >> "$STUB_LOG"
[ "$#" = 4 ] && [ "$1" = -R ] && [ "$3" = -o ] || { echo "age stub: unexpected arguments: $*" >&2; exit 2; }
if [ "${STUB_AGE_FAIL:-0}" = 1 ]; then echo age-encryption.org/v1 > "$4"; echo "age: error: no space left on device" >&2; exit 1; fi
keys="$(grep -c '^age1' "$2")"
[ "${STUB_AGE_DROP:-0}" = 1 ] && keys=$((keys - 1))
{
  echo age-encryption.org/v1
  for ((i = 0; i < keys; i++)); do echo "-> X25519 stub$i"; echo c3R1Ygo; done
  echo '--- stubmac'
  base64
} > "$4"
STUB
cp "$T/bin/docker" "$T/noage/docker"
command -v sha256sum > /dev/null 2>&1 || printf '#!/usr/bin/env bash\nshasum -a 256 "$@"\n' > "$T/bin/sha256sum"
chmod +x "$T/bin/"* "$T/noage/"*
# Public keys of the right shape, made up: the stub age reads only their number.
key() { printf 'age1%058d\n' "$1"; }
{ echo '# Oleksandr'; key 1; echo '# Asbjørn'; key 2; echo '# Bjarte'; key 3; } > "$T/recipients.txt"
WANT_SHA="$(printf '%s\n' "$DUMP" | env PATH="$T/bin:$PATH" sha256sum | cut -c1-16)"
stamp() { date -u -d "@$1" +%Y%m%d-%H%M 2> /dev/null || date -u -r "$1" +%Y%m%d-%H%M; }
NOW="$(date -u +%s)"
ago() { echo "deploy-$(stamp $((NOW - $1 * 86400)))"; } # ago <days>

fresh() {
  rm -rf "$T/root" "$T/tmp"
  mkdir -p "$T/root" "$T/tmp"
  : > "$T/log"
}
# run [VAR=value ...]: the script on stdin of `bash -s`, as `ssh -T host 'bash -s' < remote-backup.sh`
run() {
  env PATH="$T/bin:$PATH" STUB_LOG="$T/log" STUB_DUMP="$DUMP" BACKUP_ROOT="$T/root" VARDE_RECIPIENTS="$T/recipients.txt" \
    TMPDIR="$T/tmp" "$@" bash -s < "$SCRIPT" > "$T/out" 2>&1
}
copies() { find "$T/root" -maxdepth 1 -name 'deploy-2*' | sort; }
left_nothing() { # <name>: no copy directory, no temp file, no plain dump
  if [ -z "$(copies)" ] && [ -z "$(ls -A "$T/tmp")" ]; then ok "$1 leaves nothing"; else bad "$1 left: $(find "$T/root" "$T/tmp")"; fi
}

# 1. a good copy: encrypted to every key, nothing plain on disk, the checks printed, the whole script read
fresh
if run; then ok "copy made"; else bad "copy: $(cat "$T/out")"; fi
D="$(copies)"
if [ "$(echo "$D" | wc -l | tr -d ' ')" = 1 ] && [ "$(ls -A "$D")" = varde-pre.dump.age ]; then ok "one directory, one file: varde-pre.dump.age"; else bad "copy files: $(find "$T/root")"; fi
if [ "$(ls -ld "$D" | cut -c1-10)" = drwx------ ] && [ "$(ls -l "$D/varde-pre.dump.age" | cut -c1-10)" = -rw------- ]; then ok "directory 0700, copy 0600"; else bad "modes: $(ls -la "$D")"; fi
if grep -qxF "age -R $T/recipients.txt -o $D/varde-pre.dump.age" "$T/log"; then ok "age gets every key of recipients.txt"; else bad "age call: $(grep '^age' "$T/log")"; fi
if [ "$(head -n 1 "$D/varde-pre.dump.age")" = age-encryption.org/v1 ] && ! grep -rq PGDMP "$T/root" "$T/tmp"; then ok "no plain dump on disk"; else bad "plain data on disk"; fi
if [ -z "$(ls -A "$T/tmp")" ]; then ok "temp files gone"; else bad "temp left: $(ls -A "$T/tmp")"; fi
if grep -qxF "sha256 of the dump before age: $WANT_SHA" "$T/out"; then ok "sha256 of the plain dump printed"; else bad "sha line: $(cat "$T/out")"; fi
if grep -qxF "age: 3 keys of $T/recipients.txt" "$T/out" && grep -qx 'responses: 3' "$T/out" && grep -qx 'snapshots: 3' "$T/out"; then ok "keys and counts printed"; else bad "checks: $(cat "$T/out")"; fi
if grep -q ' varde-pre.dump.age$' "$T/out" && [ "$(tail -n 1 "$T/out")" = "dir: $D" ]; then ok "size line and dir: printed, script read to the end"; else bad "tail: $(cat "$T/out")"; fi
if ! grep -q -- ' -i ' "$T/log"; then ok "no docker exec -i"; else bad "docker exec -i: $(cat "$T/log")"; fi

# 2. refused before anything is written
fresh
if run VARDE_RECIPIENTS="$T/missing.txt"; then bad "missing recipients.txt accepted"; else grep -q 'missing.txt is not readable' "$T/out" && ok "missing recipients.txt refused" || bad "missing: $(cat "$T/out")"; fi
left_nothing "missing recipients.txt"
{ key 1; key 2; } > "$T/two.txt"
if run VARDE_RECIPIENTS="$T/two.txt"; then bad "two keys accepted"; else grep -q 'has 2 age keys, 3 needed' "$T/out" && ok "two keys refused" || bad "two keys: $(cat "$T/out")"; fi
{ cat "$T/recipients.txt"; echo "age1pq1$(printf 'q%.0s' $(seq 1 200))"; } > "$T/pq.txt"
if run VARDE_RECIPIENTS="$T/pq.txt"; then bad "post-quantum key accepted"; else grep -q 'post-quantum key' "$T/out" && ok "post-quantum key refused" || bad "pq: $(cat "$T/out")"; fi
{ cat "$T/recipients.txt"; echo 'not a key'; } > "$T/junk.txt"
if run VARDE_RECIPIENTS="$T/junk.txt"; then bad "a line that is not a key accepted"; else grep -q 'line that is not an age key' "$T/out" && ok "a line that is not a key refused" || bad "junk: $(cat "$T/out")"; fi
left_nothing "refused recipients"
if [ ! -s "$T/log" ]; then ok "no pg_dump before the checks"; else bad "called: $(cat "$T/log")"; fi
if PATH=/usr/bin:/bin command -v age > /dev/null; then
  echo "skip age missing: this machine has age in /usr/bin"
else
  fresh
  if env PATH="$T/noage:/usr/bin:/bin" STUB_LOG="$T/log" BACKUP_ROOT="$T/root" VARDE_RECIPIENTS="$T/recipients.txt" TMPDIR="$T/tmp" \
    "$BASH" -s < "$SCRIPT" > "$T/out" 2>&1; then bad "a host without age accepted"; else grep -q 'age is not installed on this host: apt-get install age' "$T/out" && ok "a host without age is refused with the way out" || bad "no age: $(cat "$T/out")"; fi
  left_nothing "a host without age"
fi
fresh
s="$(date -u +%s)"
mkdir -p "$T/root/deploy-$(stamp "$s")" "$T/root/deploy-$(stamp $((s + 60)))" # the minute may turn meanwhile
echo kept > "$T/root/deploy-$(stamp "$s")/varde-pre.dump.age"
cp "$T/root/deploy-$(stamp "$s")/varde-pre.dump.age" "$T/root/deploy-$(stamp $((s + 60)))/"
if run; then bad "a second copy in the same minute accepted"; else grep -q 'exists already (one copy a minute)' "$T/out" && ok "a second copy in the same minute refused" || bad "same minute: $(cat "$T/out")"; fi
if [ "$(cat "$T/root/deploy-$(stamp "$s")/varde-pre.dump.age")" = kept ]; then ok "the copy of that minute is untouched"; else bad "the copy of that minute changed"; fi

# 3. failures during the copy leave nothing behind
for c in "STUB_DUMP_FAIL=1|pg_dump: error" "STUB_AGE_FAIL=1|no space left" "STUB_DUMP_EMPTY=1|pg_dump wrote nothing" "STUB_AGE_DROP=1|not encrypted to all 3 keys"; do
  fresh
  if run "${c%%|*}"; then bad "${c%%|*} passed"; else grep -q "${c#*|}" "$T/out" && ok "${c%%|*} fails the copy" || bad "${c%%|*}: $(cat "$T/out")"; fi
  left_nothing "${c%%|*}"
done

# 4. after a good copy: the newest three that are not older than 7 days stay; a directory goes only when it holds
# one copy file; names that are not copies, links and files are never touched
fresh
for d in "$(ago 1)" "$(ago 2)" "$(ago 3)" deploy-20200101-0000; do mkdir "$T/root/$d"; done
echo x > "$T/root/$(ago 1)/varde-pre.dump.age"
echo x > "$T/root/$(ago 2)/varde-pre.dump"
echo x > "$T/root/$(ago 3)/varde-pre.dump.age"
echo x > "$T/root/deploy-20200101-0000/varde-pre.dump" # plain, from before 0.6
mkdir "$T/root/deploy-20200102-0000" "$T/root/deploy-20200103-0000" "$T/root/deploy-20200105-0000" "$T/root/deploy-2026-by-hand" "$T/elsewhere"
echo x > "$T/root/deploy-20200102-0000/varde-pre.dump"
echo notes > "$T/root/deploy-20200102-0000/notes.txt"
mkdir "$T/root/deploy-20200105-0000/varde-pre.dump.age"
echo x > "$T/root/deploy-2026-by-hand/varde-pre.dump"
echo x > "$T/root/deploy-20200104-0000"
echo x > "$T/elsewhere/varde-pre.dump"
ln -s "$T/elsewhere" "$T/root/deploy-20200106-0000"
if run; then ok "copy with old copies around"; else bad "copy with old copies: $(cat "$T/out")"; fi
NEW="$(sed -n 's/^dir: //p' "$T/out")"
want="$(printf '%s\n' "$T/root/$(ago 1)" "$T/root/$(ago 2)" "$NEW" "$T/root/deploy-20200102-0000" "$T/root/deploy-20200103-0000" \
  "$T/root/deploy-20200104-0000" "$T/root/deploy-20200105-0000" "$T/root/deploy-20200106-0000" "$T/root/deploy-2026-by-hand" | sort)"
if [ "$(copies)" = "$want" ]; then ok "three newest copies stay, the fourth and the old plain one go"; else bad "left: $(copies)"; fi
if grep -qxF "copy $(ago 3) removed (more than 3 copies)" "$T/out" && grep -qxF 'copy deploy-20200101-0000 removed (older than 7 days)' "$T/out"; then ok "each removal says why"; else bad "removal lines: $(cat "$T/out")"; fi
if grep -qxF 'copy deploy-20200102-0000 stays (older than 7 days): not just one copy file in it' "$T/out" && grep -q '^copy deploy-20200103-0000 stays' "$T/out" && grep -q '^copy deploy-20200105-0000 stays' "$T/out"; then ok "a directory with more than one copy file stays, and says so"; else bad "stays lines: $(cat "$T/out")"; fi
if [ -f "$T/elsewhere/varde-pre.dump" ] && [ -f "$T/root/deploy-2026-by-hand/varde-pre.dump" ] && [ -f "$T/root/deploy-20200102-0000/notes.txt" ]; then ok "links, other names and other files untouched"; else bad "touched: $(find "$T/root" "$T/elsewhere")"; fi
fresh
mkdir "$T/root/$(ago 8)"
echo x > "$T/root/$(ago 8)/varde-pre.dump.age"
if run && [ "$(copies | wc -l | tr -d ' ')" = 1 ] && grep -qxF "copy $(ago 8) removed (older than 7 days)" "$T/out"; then ok "a copy older than 7 days goes even when it is one of the newest three"; else bad "8 days: $(copies) $(cat "$T/out")"; fi
fresh
for d in "$(ago 1)" "$(ago 2)" "$(ago 3)" "$(ago 9)"; do mkdir "$T/root/$d" && echo x > "$T/root/$d/varde-pre.dump"; done
if run STUB_DUMP_FAIL=1; then bad "failed copy passed"; elif [ "$(copies | wc -l | tr -d ' ')" = 4 ]; then ok "a failed copy removes no old copy"; else bad "failed copy pruned: $(copies)"; fi
if [ "$(id -u)" = 0 ]; then
  echo "skip undeletable copy: root deletes it anyway"
else
  chmod 0500 "$T/root/$(ago 9)"
  if run && grep -qxF "WARNING: copy $(ago 9) was not removed" "$T/out" && grep -q '^dir: ' "$T/out"; then ok "a copy that cannot go is a warning, not a failure"; else bad "undeletable: $(cat "$T/out")"; fi
  chmod 0700 "$T/root/$(ago 9)"
fi

if [ "$FAILS" -eq 0 ]; then echo "all ok"; else echo "$FAILS failed"; exit 1; fi
