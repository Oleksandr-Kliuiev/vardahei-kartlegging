#!/usr/bin/env bash
# One time on a server that was set up before IMPROVEMENT-PLAN 1.1, and after every restore of a copy (README (е)):
# the tables of the database varde get an owner of their own, so that the running application can no longer rewrite
# its journals. Run by the hosting operator on the VPS as root:
#   bash /opt/varde/sql/split-owner.sh           the application keeps running; every table is locked for a moment
#   bash /opt/varde/sql/split-owner.sh --undo    back to one role
#   1. pg_hba: the new role is let in beside the two others (a copy of the file stays next to it)
#   2. varde-split-owner.sql and varde-roles-check.sql in one transaction: all of it or nothing
#   3. /etc/varde/migrate.env (0600): from here on deploy.sh runs migrations with it, and only it
#   4. varde_migrator signs in over TCP, as the migrations will
# A run that stopped half way is run again: every step looks at what is there. The order with the deploy of migration
# 20261228120000_append_only_journals is free. Prints no password; none reaches argv or a log. The superuser channel
# is the unix socket inside the container (README, first line).
#
# Environment (the test overrides it): VARDE_DB_CONTAINER atlas-db-1, VARDE_DB_HOST atlas-db-1, VARDE_DBNAME varde,
#   VARDE_MIGRATE_ENV /etc/varde/migrate.env
set -euo pipefail
umask 077
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
container=${VARDE_DB_CONTAINER:-atlas-db-1}
db_host=${VARDE_DB_HOST:-atlas-db-1}
dbname=${VARDE_DBNAME:-varde}
migrate_env=${VARDE_MIGRATE_ENV:-/etc/varde/migrate.env}
old='varde_app,varde_backup'
new='varde_app,varde_migrator,varde_backup'

die() {
  echo "split-owner stopped: $*" >&2
  exit 1
}
# su <db> [psql arguments]: superuser psql; the statements come on stdin or with -c.
su() {
  local db=$1
  shift
  docker exec -i "$container" sh -c 'exec psql -X -q -U "${POSTGRES_USER:-postgres}" -v ON_ERROR_STOP=1 -d "$@"' psql "$db" "$@"
}
ask() { su "$1" -tAc "$2" < /dev/null; }
# in_one <statements>: on stdin of psql, never in argv; tried again while the application holds a table. They end with
# `\echo committed`: psql is content with an input that breaks off inside a transaction, this is not.
in_one() {
  local try out
  for try in 1 2 3 4 5 6 7 8; do
    if out=$(su "$dbname" 2>&1 <<< "$1") && [ "$(tail -n 1 <<< "$out")" = committed ]; then
      sed -e '$d' -e 's/^/  /' <<< "$out"
      return 0
    fi
    grep -q 'lock timeout' <<< "$out" || break
    echo "a table is in use, try $try of 8"
    sleep 2
  done
  echo "$out" >&2
  return 1
}
for f in varde-split-owner.sql varde-roles-check.sql varde-join-owner.sql; do [ -s "$here/$f" ] || die "$here/$f is missing"; done

if [ "${1:-}" = --undo ]; then
  if [ "$(ask postgres "SELECT count(*) FROM pg_roles WHERE rolname = 'varde_migrator'")" = 1 ]; then
    in_one "$(cat "$here/varde-join-owner.sql")" || die "nothing was changed"
  fi
  rm -f -- "$migrate_env"
  # The name of a role that is gone does no harm in pg_hba, and the next run finds it there.
  echo "split-owner undone: varde_app owns the tables again"
  exit 0
fi
[ $# -eq 0 ] || die "unknown argument $1"

hba=$(ask postgres 'SHOW hba_file')
[ -n "$hba" ] || die "no hba_file"
lines=$(docker exec "$container" cat "$hba")
if ! grep -qF "$new" <<< "$lines"; then
  [ "$(grep -cE "^host[[:space:]]+(all|${dbname})[[:space:]]+${old}[[:space:]]" <<< "$lines")" = 2 ] ||
    die "$hba does not have the two lines of pg_hba.varde.conf with $old; see README (в)"
  copy="$hba.bak-$(date -u +%Y%m%dT%H%M%SZ)"
  docker exec "$container" cp -p "$hba" "$copy"
  # The new text is whole inside the container before the file is touched. The same file, not a new one: owner, mode
  # and a bind mount stay as they are. If the writing itself fails, the copy goes back.
  want=$(printf '%s\n' "${lines//$old/$new}" | wc -c | tr -d ' ')
  # shellcheck disable=SC2016  # the shell inside the container expands these
  printf '%s\n' "${lines//$old/$new}" | docker exec -i "$container" sh -c '
    t=$(mktemp) && trap "rm -f \"$t\"" EXIT && cat > "$t" && [ "$(wc -c < "$t" | tr -d " ")" = "$3" ] || exit 1
    cat "$t" > "$1" && cmp -s "$t" "$1" && exit 0
    cat "$2" > "$1"; cmp -s "$2" "$1" && exit 1; exit 2' sh "$hba" "$copy" "$want" || {
    [ $? = 2 ] && die "$hba IS DAMAGED: the server runs on what it has loaded, but must not restart before $copy is put back"
    die "$hba could not be written; it is as it was"
  }
  echo "pg_hba: varde_migrator added (before: $copy)"
fi
# Every run, not only the one that wrote the file: a run may have stopped between the writing and this.
if [ "$(ask postgres 'SELECT count(*) FROM pg_hba_file_rules WHERE error IS NOT NULL')" != 0 ]; then
  die "$hba has a line PostgreSQL cannot read, so it was not loaded: SELECT * FROM pg_hba_file_rules WHERE error IS NOT NULL"
fi
ask postgres 'SELECT pg_reload_conf()' > /dev/null

pw=$(openssl rand -hex 32)
# Put together before anything runs: without the whole of it there is no COMMIT, and no run.
statements=$(printf '\\set migrator_pw %s\n' "$pw" && cat "$here/varde-split-owner.sql" "$here/varde-roles-check.sql" && printf 'COMMIT;\n\\echo committed\n')
in_one "$statements" ||
  die "nothing was changed in the database"
echo "database: varde_migrator owns the tables, rights checked"

mkdir -p "$(dirname "$migrate_env")"
tmp=$(mktemp "$migrate_env.XXXXXX")
printf 'DATABASE_URL=postgresql://varde_migrator:%s@%s:5432/%s\n' "$pw" "$db_host" "$dbname" > "$tmp"
chmod 600 "$tmp"
mv -f -- "$tmp" "$migrate_env"
echo "$migrate_env written"

# Over TCP inside the container, where the lines of pg_hba decide; the password goes by the environment.
who=$(PGPASSWORD=$pw docker exec -e PGPASSWORD "$container" psql -X -h 127.0.0.1 -U varde_migrator -d "$dbname" -tAc 'SELECT current_user') ||
  die "varde_migrator cannot sign in; the application is not affected, a deploy with migrations is"
[ "$who" = varde_migrator ] || die "signed in as '$who'"
echo "split ok"
