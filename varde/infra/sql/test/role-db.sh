#!/usr/bin/env bash
# Runs a command on a new database with the roles of production (IMPROVEMENT-PLAN 1.1):
#   DATABASE_URL=<superuser> bash infra/sql/test/role-db.sh <database> <command ...>
# The command gets DATABASE_URL of varde_migrator, which owns the tables, and VARDE_E2E_APP_DATABASE_URL of varde_app,
# which the server under test signs in with. Everywhere else in the tests one superuser does both, and a right the
# application lacks would show on the server first. Roles belong to the whole test server: one run at a time.
set -euo pipefail
sql=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
varde=$(cd "$sql/../.." && pwd)
: "${DATABASE_URL:?DATABASE_URL of a superuser is required}"
dbname=${1:?usage: role-db.sh <database> <command ...>}
shift
[[ "$dbname" =~ ^varde_e2e_[a-z0-9_]+$ ]] || { echo "role-db: a database called varde_e2e_… is needed, not $dbname" >&2; exit 1; }
image=postgres:17.12-bookworm
# shellcheck disable=SC2016  # the program expands its own template
eval "$(node -e '
const u = new URL(process.env.DATABASE_URL);
const q = (s) => "\x27" + s.replace(/\x27/g, "\x27\\\x27\x27") + "\x27";
console.log(`export PGHOST=${q(u.hostname)} PGPORT=${q(u.port || "5432")}`);
console.log(`export PGUSER=${q(decodeURIComponent(u.username))} PGPASSWORD=${q(decodeURIComponent(u.password))}`);
')"
psql_cmd="docker run --rm -i --network host -e PGHOST -e PGPORT -e PGUSER -e PGPASSWORD $image psql -X -q -v ON_ERROR_STOP=1"
tmp=$(mktemp -d)
clean() {
  printf 'SET client_min_messages = warning;\nDROP DATABASE IF EXISTS %s WITH (FORCE);\nDROP ROLE IF EXISTS varde_migrator, varde_app, varde_backup, varde_audit_owner;\n' "$dbname" |
    $psql_cmd -d postgres || echo "role-db: $dbname or the Varde roles are still on this server (another database uses them)" >&2
}
trap 'clean; rm -rf "$tmp"' EXIT
clean
VARDE_PSQL_CMD="$psql_cmd" VARDE_CONFIG_DIR="$varde/config" VARDE_APP_ENV="$tmp/app.env" VARDE_BACKUP_ENV="$tmp/backup.env" \
  VARDE_MIGRATE_ENV="$tmp/migrate.env" VARDE_DB_HOST="$PGHOST" VARDE_DB_PORT="$PGPORT" VARDE_DBNAME="$dbname" bash "$sql/bootstrap.sh"
DATABASE_URL=$(sed -n 's/^DATABASE_URL=//p' "$tmp/migrate.env")
VARDE_E2E_APP_DATABASE_URL=$(sed -n 's/^DATABASE_URL=//p' "$tmp/app.env")
export DATABASE_URL VARDE_E2E_APP_DATABASE_URL
# The address of the superuser stays with this script, for the cleaning at the end.
env -u PGHOST -u PGPORT -u PGUSER -u PGPASSWORD "$@"
