#!/usr/bin/env bash
# shellcheck disable=SC2015,SC2012  # `check && ok || bad`: ok never fails; ls reads the test's own directories
# remote-backup.sh without a VPS (IMPROVEMENT-PLAN 0.6): fed to `bash -s` on stdin as deploy.sh does, with a stub
# `docker`: pg_dump prints a synthetic dump, pg_restore reads it, `age` writes an age-like header and the input in
# base64 (the real encryption runs in infra/backup/test/roundtrip.sh). Checked: with keys only the encrypted copy
# stays, with bootstrap's placeholder a plain one and a warning, a failed or refused run leaves nothing, and after
# a good copy the newest three young copies stay.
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

mkdir -p "$T/bin"
DUMP='PGDMP synthetic dump of the test'
cat > "$T/bin/docker" << 'STUB'
#!/usr/bin/env bash
echo "docker $*" >> "$STUB_LOG"
case "$*" in
  "image inspect varde-backup:pg17-1") [ "${STUB_NO_IMAGE:-0}" = 1 ] && exit 1; echo '[]' ;;
  "exec atlas-db-1 sh -c pg_dump"*)
    [ "${STUB_DUMP_FAIL:-0}" = 1 ] && { echo "pg_dump: error: connection to server failed" >&2; exit 1; }
    [ "${STUB_DUMP_EMPTY:-0}" = 1 ] || printf '%s\n' "$STUB_DUMP" ;;
  "exec -i atlas-db-1 pg_restore --exit-on-error --file=/dev/null")
    [ "${STUB_RESTORE_FAIL:-0}" = 1 ] && { echo "pg_restore: error: could not read from input file" >&2; exit 1; }
    [ "$(cat)" = "$STUB_DUMP" ] ;;
  "run --rm --pull=never --network=none -i -v "*":/recipients:ro varde-backup:pg17-1 age -R /recipients")
    # a header like age's (one X25519 stanza per key), then the input in base64
    if [ "${STUB_AGE_FAIL:-0}" = 1 ]; then echo age-encryption.org/v1; echo "age: error: no space left on device" >&2; exit 1; fi
    args="$*"
    file="${args#*-v }"
    keys="$(grep -c '^age1' "${file%%:/recipients*}")"
    [ "${STUB_AGE_DROP:-0}" = 1 ] && keys=$((keys - 1))
    echo age-encryption.org/v1
    for ((i = 0; i < keys; i++)); do echo "-> X25519 stub$i"; echo c3R1Ygo; done
    echo '--- stubmac'
    base64 ;;
  "exec atlas-db-1 sh -c exec psql"*) echo 3 ;;
  *) echo "docker stub: unexpected $*" >&2; exit 2 ;;
esac
STUB
command -v sha256sum > /dev/null 2>&1 || printf '#!/usr/bin/env bash\nshasum -a 256 "$@"\n' > "$T/bin/sha256sum"
chmod +x "$T/bin/"*
# Public keys of the right shape, made up: the stub age reads only their number.
key() { printf 'age1%058d\n' "$1"; }
{ echo '# Oleksandr'; key 1; echo '# Asbjørn'; key 2; echo '# Bjarte'; key 3; } > "$T/recipients.txt"
WANT_SHA="$(printf '%s\n' "$DUMP" | env PATH="$T/bin:$PATH" sha256sum | cut -c1-16)"
echo '# age recipients: pending (backup deferred 13.10)' > "$T/pending.txt"
stamp() { date -u -d "@$1" +%Y%m%d-%H%M 2> /dev/null || date -u -r "$1" +%Y%m%d-%H%M; }
NOW="$(date -u +%s)"
ago() { echo "deploy-$(stamp $((NOW - $1 * 86400)))"; } # ago <days>: a name from before 21.12
since() { echo "$(ago "$1")07-aB3xYz"; }                   # since <days>: a name with seconds and a suffix

fresh() {
  rm -rf "$T/root" "$T/tmp"
  mkdir -p "$T/root" "$T/tmp"
  : > "$T/log"
}
# run [VAR=value ...]: the script on stdin of `bash -s`, as `ssh -T host 'bash -s' < remote-backup.sh`
run() {
  env PATH="$T/bin:$PATH" STUB_LOG="$T/log" STUB_DUMP="$DUMP" BACKUP_ROOT="$T/root" VARDE_BACKUP_RECIPIENTS="$T/recipients.txt" \
    TMPDIR="$T/tmp" "$@" bash -s < "$SCRIPT" > "$T/out" 2>&1
}
copies() { find "$T/root" -maxdepth 1 -name 'deploy-2*' | sort; }
left_nothing() { # <name>: no copy directory, no temp file, no plain dump
  if [ -z "$(copies)" ] && [ -z "$(ls -A "$T/tmp")" ]; then ok "$1 leaves nothing"; else bad "$1 left: $(find "$T/root" "$T/tmp")"; fi
}

# 1. a good copy: encrypted to every key, nothing plain left, the checks printed, the whole script read
fresh
if run; then ok "copy made"; else bad "copy: $(cat "$T/out")"; fi
D="$(copies)"
if [ "$(echo "$D" | wc -l | tr -d ' ')" = 1 ] && [ "$(ls -A "$D")" = varde-pre.dump.age ]; then ok "one directory, one file: varde-pre.dump.age"; else bad "copy files: $(find "$T/root")"; fi
if [[ "${D##*/}" =~ ^deploy-[0-9]{8}-[0-9]{6}-[A-Za-z0-9]{6}$ ]]; then ok "a directory of its own, to the second"; else bad "name: $D"; fi
if [ "$(ls -ld "$D" | cut -c1-10)" = drwx------ ] && [ "$(ls -l "$D/varde-pre.dump.age" | cut -c1-10)" = -rw------- ]; then ok "directory 0700, copy 0600"; else bad "modes: $(ls -la "$D")"; fi
if grep -qF -- "-v $T/recipients.txt:/recipients:ro varde-backup:pg17-1 age -R /recipients" "$T/log"; then ok "age gets recipients.txt"; else bad "age call: $(grep age "$T/log")"; fi
if [ "$(head -n 1 "$D/varde-pre.dump.age")" = age-encryption.org/v1 ] && ! grep -rq PGDMP "$T/root" "$T/tmp"; then ok "no plain dump left"; else bad "plain data on disk"; fi
r="$(grep -n 'pg_restore' "$T/log" | cut -d: -f1)"
a="$(grep -n 'age -R' "$T/log" | cut -d: -f1)"
if [ -n "$r" ] && [ -n "$a" ] && [ "$r" -lt "$a" ]; then ok "the dump is read back before it is encrypted"; else bad "order: $(cat "$T/log")"; fi
if grep -qxF "sha256 of the dump: $WANT_SHA" "$T/out"; then ok "sha256 of the plain dump printed"; else bad "sha line: $(cat "$T/out")"; fi
if grep -qxF "age: 3 keys of $T/recipients.txt" "$T/out" && grep -qx 'responses: 3' "$T/out" && grep -qx 'snapshots: 3' "$T/out"; then ok "keys and counts printed"; else bad "checks: $(cat "$T/out")"; fi
if grep -q '/varde-pre.dump.age$' "$T/out" && [ "$(tail -n 1 "$T/out")" = "dir: $D" ]; then ok "size line and dir: printed, script read to the end"; else bad "tail: $(cat "$T/out")"; fi
if run && [ "$(copies | wc -l | tr -d ' ')" = 2 ]; then ok "a second run at once has a directory of its own"; else bad "second run: $(copies) $(cat "$T/out")"; fi

# 1b. before the keys are there (bootstrap's placeholder) a deploy is not stopped: a plain copy, and it says so
fresh
if run VARDE_BACKUP_RECIPIENTS="$T/pending.txt" && [ "$(ls -A "$(copies)")" = varde-pre.dump ] && grep -qx "$DUMP" "$(copies)/varde-pre.dump"; then ok "placeholder: a plain copy"; else bad "placeholder: $(cat "$T/out")"; fi
if grep -q 'this deploy copy is unencrypted' "$T/out" && [ "$(ls -l "$(copies)/varde-pre.dump" | cut -c1-10)" = -rw------- ] && ! grep -q 'age' "$T/log"; then ok "the warning is printed, the copy is 0600"; else bad "placeholder warning: $(cat "$T/out")"; fi

# 2. refused before anything is written
fresh
refused() { # <name> <recipients file> <words>
  if run VARDE_BACKUP_RECIPIENTS="$2"; then bad "$1 accepted"; elif grep -q "$3" "$T/out"; then ok "$1 refused"; else bad "$1: $(cat "$T/out")"; fi
}
refused "missing recipients.txt" "$T/missing.txt" 'missing.txt is missing or not readable'
{ key 1; key 2; } > "$T/two.txt"
refused "two keys" "$T/two.txt" 'has 2 age keys, 3 needed'
{ key 1; key 1; key 1; } > "$T/same.txt"
refused "one key three times" "$T/same.txt" 'has 1 age keys, 3 needed'
{ cat "$T/recipients.txt"; echo "age1pq1$(printf 'q%.0s' $(seq 1 200))"; } > "$T/pq.txt"
refused "post-quantum key" "$T/pq.txt" 'post-quantum key'
{ cat "$T/recipients.txt"; echo 'not a key'; } > "$T/junk.txt"
refused "a line that is not a key" "$T/junk.txt" 'line that is not an age key'
{ cat "$T/pending.txt"; key 1; } > "$T/half.txt"
refused "the placeholder with one key" "$T/half.txt" 'has 1 age keys, 3 needed'
: > "$T/empty.txt"
refused "an empty file" "$T/empty.txt" 'has 0 age keys, 3 needed'
if run STUB_NO_IMAGE=1; then bad "a host without the image accepted"; elif grep -q 'image varde-backup:pg17-1 is not on this host' "$T/out"; then ok "a host without the image is refused with the way out"; else bad "no image: $(cat "$T/out")"; fi
left_nothing "refused runs"
if ! grep -q pg_dump "$T/log"; then ok "no pg_dump before the checks"; else bad "called: $(cat "$T/log")"; fi

# 3. failures during the copy leave nothing behind
for c in "STUB_DUMP_FAIL=1|pg_dump: error" "STUB_RESTORE_FAIL=1|could not read from input file" "STUB_AGE_FAIL=1|no space left" "STUB_DUMP_EMPTY=1|pg_dump wrote nothing" "STUB_AGE_DROP=1|not encrypted to all 3 keys"; do
  fresh
  if run "${c%%|*}"; then bad "${c%%|*} passed"; else grep -q "${c#*|}" "$T/out" && ok "${c%%|*} fails the copy" || bad "${c%%|*}: $(cat "$T/out")"; fi
  left_nothing "${c%%|*}"
done

# 4. after a good copy: the newest three that are not older than 7 days stay; a directory goes only when it holds
# one copy file; names that are not copies, links and files are never touched
fresh
for d in "$(since 1)" "$(ago 2)" "$(ago 3)" "$(since 4)" deploy-20200101-0000 deploy-20200107-000000-aB3xYz "$(ago 5)" "$(since 0)"; do mkdir "$T/root/$d"; done
echo x > "$T/root/$(since 1)/varde-pre.dump.age"
echo x > "$T/root/$(since 4)/varde-pre.dump"
echo x > "$T/root/deploy-20200107-000000-aB3xYz/varde-pre.dump"
echo x > "$T/root/$(ago 5)/.dump.partial" # a run that was killed days ago
echo x > "$T/root/$(since 0)/.dump.partial" # one that may still be running
echo x > "$T/root/$(ago 2)/varde-pre.dump"
echo x > "$T/root/$(ago 3)/varde-pre.dump.age"
echo x > "$T/root/deploy-20200101-0000/varde-pre.dump" # plain, from before 0.6
mkdir "$T/root/deploy-20200102-0000" "$T/root/deploy-20200103-0000" "$T/root/deploy-20200105-0000" "$T/root/deploy-2026-by-hand" "$T/elsewhere" # 0103: empty
echo x > "$T/root/deploy-20200102-0000/varde-pre.dump"
echo notes > "$T/root/deploy-20200102-0000/notes.txt"
mkdir "$T/root/deploy-20200105-0000/varde-pre.dump.age"
echo x > "$T/root/deploy-2026-by-hand/varde-pre.dump"
echo x > "$T/root/deploy-20200104-0000"
echo x > "$T/elsewhere/varde-pre.dump"
ln -s "$T/elsewhere" "$T/root/deploy-20200106-0000"
if run; then ok "copy with old copies around"; else bad "copy with old copies: $(cat "$T/out")"; fi
NEW="$(sed -n 's/^dir: //p' "$T/out")"
want="$(printf '%s\n' "$T/root/$(since 0)" "$T/root/$(since 1)" "$T/root/$(ago 2)" "$NEW" "$T/root/deploy-20200102-0000" \
  "$T/root/deploy-20200104-0000" "$T/root/deploy-20200105-0000" "$T/root/deploy-20200106-0000" "$T/root/deploy-2026-by-hand" | sort)"
if [ "$(copies)" = "$want" ]; then ok "three newest copies stay, the fourth and the old plain one go"; else bad "left: $(copies)"; fi
if grep -qxF "copy $(ago 3) removed (more than 3 copies)" "$T/out" && grep -qxF "copy $(since 4) removed (more than 3 copies)" "$T/out" && grep -qxF 'copy deploy-20200107-000000-aB3xYz removed (older than 7 days)' "$T/out" && grep -qxF 'copy deploy-20200101-0000 removed (older than 7 days)' "$T/out"; then ok "each removal says why"; else bad "removal lines: $(cat "$T/out")"; fi
if grep -qxF 'copy deploy-20200102-0000 stays (older than 7 days): not just one copy file in it' "$T/out" && grep -q '^copy deploy-20200105-0000 stays' "$T/out"; then ok "a directory with more than one copy file stays, and says so"; else bad "stays lines: $(cat "$T/out")"; fi
if grep -qxF "unfinished copy $(ago 5) removed" "$T/out" && grep -qxF "unfinished copy deploy-20200103-0000 removed" "$T/out" && [ -f "$T/root/$(since 0)/.dump.partial" ]; then ok "what a killed run left goes after a day, not at once"; else bad "unfinished: $(cat "$T/out")"; fi
if [ -f "$T/elsewhere/varde-pre.dump" ] && [ -f "$T/root/deploy-2026-by-hand/varde-pre.dump" ] && [ -f "$T/root/deploy-20200102-0000/notes.txt" ]; then ok "links, other names and other files untouched"; else bad "touched: $(find "$T/root" "$T/elsewhere")"; fi
fresh
hours() { echo "deploy-$(stamp $((NOW - $1 * 3600)))07-aB3xYz"; } # hours <hours>
mkdir "$T/root/$(hours 5)" "$T/root/$(hours 6)" "$T/root/$(hours 7)" "$T/root/$(hours 30)" "$T/root/$(hours 50)"
echo notes > "$T/root/$(hours 6)/notes.txt"
: > "$T/root/$(hours 7)/varde-pre.dump"
echo x > "$T/root/$(hours 30)/varde-pre.dump"
echo x > "$T/root/$(hours 50)/varde-pre.dump"
if run && [ "$(copies | wc -l | tr -d ' ')" = 6 ] && ! grep -q 'removed' "$T/out"; then ok "a directory without a copy in it takes no copy's place"; else bad "empty directories counted: $(copies) $(cat "$T/out")"; fi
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
