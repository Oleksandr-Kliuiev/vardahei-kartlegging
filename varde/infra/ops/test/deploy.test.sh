#!/usr/bin/env bash
# Tests of ship-image.sh / deploy.sh / rollback.sh without a VPS: `ssh` is a stub that runs the remote command string
# locally in bash (so `set -euo pipefail` and pipes behave as on the VPS), against a temp REMOTE_DIR,
# with stub `docker`, `rsync` and `curl`. The test that matters: a failing migration stops the deploy
# and leaves .env/VERSION of the running version untouched. The copy itself: remote-backup.test.sh.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OPS="$(cd "$HERE/.." && pwd)"
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT
FAILS=0
ok() { echo "ok   $1"; }
bad() { echo "FAIL $1"; FAILS=$((FAILS + 1)); }

mkdir -p "$T/bin" "$T/repo/varde/infra" "$T/repo/varde/config" "$T/repo/varde/tools/metrics" "$T/repo/varde/apps/api/prisma/migrations/20260101000000_x"
echo 'down;' > "$T/repo/varde/apps/api/prisma/migrations/20260101000000_x/down.sql"
git -C "$T/repo" init -q && git -C "$T/repo" -c user.email=t@t -c user.name=t add -A >/dev/null
git -C "$T/repo" -c user.email=t@t -c user.name=t commit -q -m init --allow-empty
SHA="$(git -C "$T/repo" rev-parse --short=12 HEAD)"
git init -q --bare "$T/origin.git"
git -C "$T/repo" remote add origin "$T/origin.git"
git -C "$T/repo" push -q origin HEAD:refs/heads/main

cat > "$T/bin/ssh" <<'STUB'
#!/usr/bin/env bash
# ssh -T host <command words...>: run the command string locally, like the remote login shell would
shift 2
if [ "$#" -ge 2 ] && [ "$1" = bash ] && [ "$2" = -s ]; then exec bash -s; fi
exec bash -c "$*"
STUB
cat > "$T/bin/docker" <<'STUB'
#!/usr/bin/env bash
echo "docker $*" >> "$STUB_LOG"
case "$*" in
  *"migrate deploy" | *"run --rm -T migrate") echo "Applying migration x"; [ "${STUB_MIGRATE_FAIL:-0}" = 1 ] && { echo "Error: P3009 migrate found failed migrations" >&2; exit 7; }; echo "All migrations have been successfully applied." ;;
  *"ps --format"*) echo "${STUB_PS:-Up 5 seconds (healthy)}" ;;
  "exec atlas-db-1 sh -c pg_dump"*) [ "${STUB_DUMP_FAIL:-0}" = 1 ] && exit 13; echo "PGDMP" ;;
  "exec -i atlas-db-1 pg_restore"*) [ "${STUB_RESTORE_FAIL:-0}" = 1 ] && exit 14; grep -qx PGDMP ;;
  *"age -R /recipients"*) [ "${STUB_AGE_FAIL:-0}" = 1 ] && exit 15; grep -qx PGDMP && { echo age-encryption.org/v1; for _ in 1 2 3; do printf '%s\n' '-> X25519 stub' c3R1Ygo; done; echo '--- stubmac'; echo ciphertext; } ;;
  "exec atlas-db-1"*) echo 3 ;;
  "image inspect varde-api:${STUB_MISSING:-none} "*) echo "No such image" >&2; exit 1 ;;
  "images varde-api"*) printf '%s\n' ${STUB_TAGS:-} ;;
  "image rm "*) [ "$*" != "image rm varde-api:${STUB_IN_USE:-none}" ] || { echo "conflict: in use" >&2; exit 1; } ;;
esac
STUB
cat > "$T/bin/df" <<'STUB'
#!/usr/bin/env bash
echo "Filesystem 1024-blocks Used Available Capacity Mounted on"
echo "/dev/sda1 100000000 1 ${STUB_FREE_KB:-25165824} 1% /"
STUB
cat > "$T/bin/rsync" <<'STUB'
#!/usr/bin/env bash
echo "rsync $*" >> "$STUB_LOG"
STUB
cat > "$T/bin/curl" <<'STUB'
#!/usr/bin/env bash
echo "{\"status\":\"ok\",\"db\":\"ok\",\"version\":\"${STUB_VERSION:?}\"}"
STUB
command -v sha256sum >/dev/null 2>&1 || printf '#!/usr/bin/env bash\nshasum -a 256 "$@"\n' > "$T/bin/sha256sum"
chmod +x "$T/bin/"*

new_remote() {
  rm -rf "$T/opt" "$T/backups"
  mkdir -p "$T/opt" "$T/backups"
  echo '# age recipients: pending (backup deferred 13.10)' > "$T/recipients"
  echo prev1234abcd > "$T/opt/VERSION"
  echo 'VARDE_SHA=prev1234abcd' > "$T/opt/.env"
  : > "$T/log"
}
run_deploy() {
  env PATH="$T/bin:$PATH" STUB_LOG="$T/log" STUB_VERSION="$SHA" VARDE_ROOT="$T/repo/varde" VARDE_REMOTE_DIR="$T/opt" VARDE_MIGRATE_ENV="$T/opt/migrate.env" \
    BACKUP_ROOT="$T/backups" VARDE_BACKUP_RECIPIENTS="$T/recipients" VARDE_WAIT_TRIES=2 VARDE_WAIT_SLEEP=0 "$@" bash "$OPS/deploy.sh" "${DEPLOY_SHA:-$SHA}" > "$T/out" 2>&1
}

# 1. green path: migration before the switch, new version written, health checked
new_remote
if run_deploy && grep -q "VARDE_SHA=$SHA" "$T/opt/.env" && [ "$(cat "$T/opt/VERSION")" = "$SHA" ]; then ok "deploy writes the new version"; else bad "green deploy"; cat "$T/out"; fi
m=$(grep -n 'migrate deploy' "$T/log" | head -1 | cut -d: -f1); u=$(grep -n 'up -d' "$T/log" | head -1 | cut -d: -f1)
if [ -n "$m" ] && [ -n "$u" ] && [ "$m" -lt "$u" ]; then ok "migrate runs before up -d"; else bad "order migrate/up"; fi
if grep -q 'run --rm -T app node .*migrate deploy$' "$T/log" && grep -q 'WARNING: the application still owns the tables' "$T/out"; then ok "before the split the app migrates, and it is said"; else bad "migration before the split"; fi
if grep -q -- "--exclude ops/" "$T/log"; then ok "ops/ is not copied to the VPS"; else bad "rsync excludes ops/"; fi
if ls "$T/backups"/deploy-*/varde-pre.dump >/dev/null 2>&1; then ok "backup made before the deploy"; else bad "backup"; fi
first="$(find "$T/backups" -name varde-pre.dump)"
for failure in STUB_DUMP_FAIL STUB_RESTORE_FAIL; do
  if ! run_deploy "$failure=1" && grep -qx PGDMP "$first" && [ "$(find "$T/backups" -type f | wc -l)" -eq 1 ]; then
    ok "$failure leaves the previous dump intact and no partial file"
  else bad "$failure damaged a backup or did not stop the deploy"; fi
done
if run_deploy && [ "$(find "$T/backups" -name varde-pre.dump | wc -l)" -eq 2 ]; then
  ok "two attempts have separate files"
else bad "backup collision"; fi
new_remote
printf 'age1%058d\n' 1 1 1 > "$T/recipients"
if ! run_deploy && [ -z "$(find "$T/backups" -type f)" ]; then
  ok "duplicate recipients refused"
else bad "duplicate recipients"; fi
printf 'age1%058d\n' 1 2 3 > "$T/recipients"
if ! run_deploy STUB_AGE_FAIL=1 && [ -z "$(find "$T/backups" -type f)" ]; then
  ok "encryption failure stops the deploy without a plaintext fallback"
else bad "age failure"; fi
if run_deploy && grep -qxF -- '-> X25519 stub' "$T/backups"/deploy-*/varde-pre.dump.age && ! grep -rq PGDMP "$T/backups" && [ "$(find "$T/backups" -type f | wc -l)" -eq 1 ]; then
  ok "configured age recipients leave only the encrypted backup"
else bad "encrypted backup"; fi

# 1b. no copy, no deploy: a refused copy (two keys only) stops before rsync, migrations and the switch
new_remote
printf 'age1%058d\n' 1 2 > "$T/recipients"
if run_deploy; then bad "deploy without a copy"; else ok "a refused copy stops the deploy"; fi
if grep -q 'has 2 age keys, 3 needed' "$T/out" && ! grep -qE '^rsync|migrate deploy|up -d' "$T/log" && [ "$(cat "$T/opt/VERSION")" = prev1234abcd ] && [ -z "$(ls "$T/backups")" ]; then ok "nothing changed without a copy"; else bad "changed without a copy"; cat "$T/out" "$T/log"; fi

# 1c. after infra/sql/split-owner.sh the owner of the tables runs the migrations, and only it (1.1)
new_remote
echo 'DATABASE_URL=x' > "$T/opt/migrate.env"
if run_deploy && grep -q 'run --rm -T migrate$' "$T/log" && ! grep -qE 'run --rm -T app|migrate deploy' "$T/log" && ! grep -q 'still owns the tables' "$T/out"; then ok "after the split the service migrate runs them"; else bad "migration after the split"; cat "$T/out" "$T/log"; fi
m=$(grep -n 'run --rm -T migrate' "$T/log" | head -1 | cut -d: -f1); u=$(grep -n 'up -d' "$T/log" | head -1 | cut -d: -f1)
if [ -n "$m" ] && [ -n "$u" ] && [ "$m" -lt "$u" ]; then ok "and before up -d"; else bad "order after the split"; fi
new_remote
echo 'DATABASE_URL=x' > "$T/opt/migrate.env"
if ! run_deploy STUB_MIGRATE_FAIL=1 && ! grep -q 'up -d' "$T/log" && [ "$(cat "$T/opt/VERSION")" = prev1234abcd ]; then ok "its failure stops the deploy too"; else bad "failed migration after the split"; fi

# 2. the old bug: the migration fails -> deploy stops, nothing is switched
new_remote
if run_deploy STUB_MIGRATE_FAIL=1; then bad "failed migration must fail the deploy"; else ok "failed migration fails the deploy"; fi
if [ "$(cat "$T/opt/VERSION")" = prev1234abcd ] && grep -q prev1234abcd "$T/opt/.env"; then ok "VERSION and .env unchanged after a failed migration"; else bad "VERSION/.env changed"; fi
if grep -q 'up -d' "$T/log"; then bad "up -d ran after a failed migration"; else ok "no up -d after a failed migration"; fi

# 3. never healthy -> non-zero
new_remote
if run_deploy STUB_PS="Up 2 seconds (health: starting)"; then bad "unhealthy app must fail the deploy"; else ok "unhealthy app fails the deploy"; fi

# 4. /health reports another version -> non-zero
new_remote
if run_deploy STUB_VERSION=other0000000; then bad "wrong version in /health must fail"; else ok "wrong /health version fails the deploy"; fi

# 5. guards: wrong sha, dirty tree
new_remote
if DEPLOY_SHA=000000000000 run_deploy; then bad "wrong sha accepted"; else ok "HEAD must equal the given sha"; fi
touch "$T/repo/varde/dirty.txt"
if run_deploy; then bad "dirty tree accepted"; else ok "dirty working tree is refused"; fi
rm "$T/repo/varde/dirty.txt"

# 5b. a commit that is not in origin/main stays off production unless that is said out loud
git -C "$T/repo" -c user.email=t@t -c user.name=t commit -q -m branch-only --allow-empty
OFF="$(git -C "$T/repo" rev-parse --short=12 HEAD)"
new_remote
if DEPLOY_SHA=$OFF run_deploy STUB_VERSION="$OFF"; then bad "a commit outside origin/main accepted"; else ok "a commit outside origin/main is refused"; fi
if [ "$(cat "$T/opt/VERSION")" = prev1234abcd ] && [ ! -s "$T/log" ]; then ok "nothing touched on the VPS before that check"; else bad "the VPS was touched"; cat "$T/log"; fi
if DEPLOY_SHA=$OFF run_deploy STUB_VERSION="$OFF" VARDE_DEPLOY_OFF_MAIN=1 && grep -q "WARNING: $OFF is not in origin/main" "$T/out"; then ok "the approved exception deploys and says so"; else bad "exception"; cat "$T/out"; fi
git -C "$T/repo" push -q origin HEAD:refs/heads/main
new_remote
if DEPLOY_SHA=$OFF run_deploy STUB_VERSION="$OFF"; then ok "the same commit deploys once main has it"; else bad "commit in main refused"; cat "$T/out"; fi
git -C "$T/repo" remote set-url origin "$T/missing.git"
if DEPLOY_SHA=$OFF run_deploy STUB_VERSION="$OFF"; then bad "unreadable origin/main accepted"; else ok "an unreadable origin/main stops the deploy"; fi
git -C "$T/repo" remote set-url origin "$T/origin.git"

# 5c. the disk: a deploy needs room before anything is written, and takes old images away after it
new_remote
if DEPLOY_SHA=$OFF run_deploy STUB_VERSION="$OFF" STUB_FREE_KB=5000000; then bad "a full disk accepted"; else ok "too little space stops the deploy"; fi
if grep -q "4 GB free on the VPS, 10 needed" "$T/out" && [ ! -s "$T/log" ] && [ -z "$(ls "$T/backups")" ]; then ok "nothing written before the space check"; else bad "space check"; cat "$T/out" "$T/log"; fi
if env PATH="$T/bin:$PATH" STUB_LOG="$T/log" STUB_FREE_KB=5000000 VARDE_ROOT="$T/repo/varde" VARDE_REMOTE_DIR="$T/opt" bash "$OPS/ship-image.sh" "$OFF" > "$T/out" 2>&1 || [ -s "$T/log" ]; then bad "image shipped to a full disk"; cat "$T/out" "$T/log"; else ok "too little space stops the image before it is built"; fi
new_remote
mkdir -p "$T/opt/images" "$T/backups/deploy-old"
for v in "$OFF" v5 v4 v3 v2 v1 prev1234abcd v0; do : > "$T/opt/images/varde-api-$v.tar.gz"; done
if DEPLOY_SHA=$OFF run_deploy STUB_VERSION="$OFF" STUB_TAGS="$OFF v5 v4 v3 v2 v1 prev1234abcd v0" STUB_IN_USE=v1 && grep -q "== deployed $OFF" "$T/out"; then ok "an image in use does not fail the deploy"; else bad "prune"; cat "$T/out"; fi
if [ "$(grep 'image rm' "$T/log" | tr '\n' ' ')" = "docker image rm varde-api:v1 docker image rm varde-api:v0 " ]; then ok "only versions past the newest five go, never the previous one"; else bad "images removed"; cat "$T/log"; fi
left=("$T/opt/images"/*)
if [ "${#left[@]}" = 6 ] && [ -e "$T/opt/images/varde-api-prev1234abcd.tar.gz" ] && [ ! -e "$T/opt/images/varde-api-v0.tar.gz" ]; then ok "their archives go with them"; else bad "archives: ${left[*]}"; fi
if [ -d "$T/backups/deploy-old" ]; then ok "copies of the data stay"; else bad "a copy of the data is gone"; fi
new_remote
echo "$OFF" > "$T/opt/VERSION" # the first try switched, but the app was not healthy in time
if DEPLOY_SHA=$OFF run_deploy STUB_VERSION="$OFF" STUB_TAGS="$OFF v5 v4 v3 v2 v1 prev1234abcd v0" && grep -q "== deployed $OFF" "$T/out" && ! grep -q 'image rm' "$T/log"; then ok "a second try of the same commit leaves every image"; else bad "repeated deploy"; cat "$T/out" "$T/log"; fi

# 6. rollback needs the down.sql and fails closed
new_remote
if env PATH="$T/bin:$PATH" STUB_LOG="$T/log" STUB_VERSION=prev1234abcd VARDE_ROOT="$T/repo/varde" VARDE_REMOTE_DIR="$T/opt" VARDE_WAIT_TRIES=2 VARDE_WAIT_SLEEP=0 bash "$OPS/rollback.sh" prev1234abcd no_such_migration >/dev/null 2>&1; then bad "rollback without down.sql"; else ok "rollback refuses a migration without down.sql"; fi
echo now1234abcde > "$T/opt/VERSION"
rollback() { env PATH="$T/bin:$PATH" STUB_LOG="$T/log" STUB_VERSION=prev1234abcd VARDE_ROOT="$T/repo/varde" VARDE_REMOTE_DIR="$T/opt" VARDE_WAIT_TRIES=2 VARDE_WAIT_SLEEP=0 "$@" bash "$OPS/rollback.sh" prev1234abcd > "$T/out" 2>&1; }
if rollback STUB_MISSING=prev1234abcd || [ "$(cat "$T/opt/VERSION")" != now1234abcde ]; then bad "rollback to an image that is gone"; else ok "rollback stops before the switch when the image is gone"; fi
if rollback && [ "$(cat "$T/opt/VERSION")" = prev1234abcd ]; then ok "rollback switches back"; else bad "rollback"; cat "$T/out"; fi

if [ "$FAILS" -eq 0 ]; then echo "all ok"; else echo "$FAILS failed"; exit 1; fi
