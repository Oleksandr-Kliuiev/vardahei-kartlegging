#!/usr/bin/env bash
# Deploy of a commit to varde.vardahei.tech (varde/infra/README.md §2–§3). Usage: deploy.sh <sha12>
# The image varde-api:<sha12> must already be on the VPS (ship-image.sh). Stops at the first failure.
# Order matters: the new version is written to .env/VERSION only AFTER the migrations succeeded,
# so a failed migration leaves the running version and its pointer untouched.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib.sh
. "$HERE/lib.sh"
SHA="${1:?usage: deploy.sh <sha12>}"
MIGRATE_ENV="${VARDE_MIGRATE_ENV:-/etc/varde/migrate.env}"
ROOT="${VARDE_ROOT:-$(cd "$HERE/../.." && pwd)}"
cd "$ROOT"
[ "$(git rev-parse --short=12 HEAD)" = "$SHA" ] || die "HEAD is not $SHA"
[ -z "$(git status --porcelain)" ] || die "the working tree is not clean"
# Production runs what main has. A version that lives only on a branch is silently taken back by the next
# deploy from main, and its migrations are then ahead of the code (13.12.2026). An approved exception
# is said out loud: VARDE_DEPLOY_OFF_MAIN=1.
git fetch -q origin main || die "cannot read origin/main"
if ! git merge-base --is-ancestor HEAD FETCH_HEAD; then
  [ "${VARDE_DEPLOY_OFF_MAIN:-0}" = 1 ] || die "$SHA is not in origin/main; merge it first (or VARDE_DEPLOY_OFF_MAIN=1 for an approved exception)"
  echo "== WARNING: $SHA is not in origin/main (VARDE_DEPLOY_OFF_MAIN=1)"
fi
require_space
PREV="$(remote "cat $REMOTE_DIR/VERSION")"
echo "== previous $PREV -> new $SHA"
remote "docker image inspect varde-api:$SHA --format '{{.Id}}' >/dev/null"
echo "== image present"
echo "== copy of the data (age, README §3.1)"
ssh -T "$HOST" 'bash -s' < "$HERE/remote-backup.sh"
echo "== rsync infra, config, metrics"
rsync -a --exclude ops/ infra/ "$HOST:$REMOTE_DIR/"
rsync -a config/ "$HOST:$REMOTE_DIR/config/"
rsync -a tools/metrics/ "$HOST:$REMOTE_DIR/metrics/"
# VARDE_SHA in the environment overrides .env for these two commands only
remote "VARDE_SHA=$SHA $COMPOSE config --images"
echo "== migrations"
# The owner of the tables signs in for this command only (plan 1.1). A server where sql/split-owner.sh has not been
# run has no such role: there the application still owns them and runs its own migrations.
tables="$(remote "if [ -f $MIGRATE_ENV ]; then echo owner; else echo app; fi")" # a lost connection stops here
if [ "$tables" = owner ]; then
  migrate="run --rm -T migrate"
else
  echo "== WARNING: the application still owns the tables: sql/split-owner.sh has not been run (infra/sql/README.md)"
  migrate="run --rm -T app node node_modules/prisma/build/index.js migrate deploy"
fi
if ! remote "VARDE_SHA=$SHA $COMPOSE $migrate </dev/null"; then
  die "migration failed; $PREV is still running and .env/VERSION are unchanged. Copy of the data: see 'dir:' above (restoring it: README §3.1). Rollback of a half-applied migration: rollback.sh $PREV <migration>"
fi
echo "== switching to $SHA"
remote "printf 'VARDE_SHA=%s\n' $SHA > $REMOTE_DIR/.env && echo $SHA > $REMOTE_DIR/VERSION"
remote "$COMPOSE up -d"
wait_healthy "$SHA" || die "the new version is not healthy; rollback.sh $PREV <migration of this release, if any>"
echo "== deployed $SHA"
if [ "$PREV" = "$SHA" ]; then
  # The second try of a deploy that was not healthy at once: VERSION no longer names the version to go back to.
  echo "== old images stay: $SHA was deployed before, so the version to go back to is not known here"
  exit 0
fi
echo "== old images"
ssh -T "$HOST" "bash -s -- $REMOTE_DIR ${VARDE_KEEP_IMAGES:-5} $SHA $PREV" < "$HERE/remote-prune.sh" ||
  echo "== WARNING: the old images are still there; the deploy itself is done"
