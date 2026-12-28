#!/usr/bin/env bash
# shellcheck disable=SC2015  # `check && ok || bad`: ok never fails
# Test of split-owner.sh (IMPROVEMENT-PLAN 1.1; job integration). Two PostgreSQL containers of its own, with the
# real pg_hba lines, the real migrations and the real job queue: one set up as the server was before 1.1 and then
# split, one made new by bootstrap.sh. In the end both must give every role exactly the same rights. Needs Docker
# and an installed workspace; touches no database of DATABASE_URL.
set -uo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
sql=$(cd "$here/.." && pwd)
varde=$(cd "$sql/../.." && pwd)
image=postgres:17.12-bookworm
was="varde-split-was-$$"
fresh="varde-split-new-$$"
T=$(mktemp -d)
trap 'docker rm -f "$was" "$fresh" > /dev/null 2>&1; rm -rf "$T"' EXIT
FAILS=0
ok() { echo "ok   $1"; }
bad() {
  echo "FAIL $1"
  FAILS=$((FAILS + 1))
}

start() { docker run -d --rm --name "$1" -e POSTGRES_PASSWORD="$(openssl rand -hex 16)" -p 127.0.0.1::5432 "$image" > /dev/null; }
port() { docker port "$1" 5432 | head -1 | sed 's/.*://'; }
wait_for() { # the server of the first start listens on the socket only and stops again: ask over TCP
  for _ in $(seq 1 120); do docker exec "$1" pg_isready -q -h 127.0.0.1 && return; sleep 0.5; done
  echo "FAIL $1 did not start"; exit 1
}
su() { docker exec -i "$1" psql -X -q -At -U postgres -v ON_ERROR_STOP=1 -d "$2"; }
hba() { # <container> <file>: the three lines before the first general host line, as README (в) says
  docker exec -i "$1" sh -c 'f=$PGDATA/pg_hba.conf; n=$(grep -n "^host" $f | head -1 | cut -d: -f1); { head -n $((n - 1)) $f; grep -v "^#"; tail -n +$n $f; } > /tmp/hba; cat /tmp/hba > $f' < "$2"
  echo 'SELECT pg_reload_conf()' | su "$1" postgres > /dev/null
}
as() { # <container> <role> <password> <sql>: over TCP, one statement; prints the answer or the error
  PGPASSWORD=$3 docker exec -e PGPASSWORD "$1" psql -X -q -At -h 127.0.0.1 -U "$2" -d varde -v ON_ERROR_STOP=1 -c "$4" 2>&1
}
migrate() { # <url> [name of the log]: every migration of the repository
  (cd "$varde/apps/api" && DATABASE_URL=$1 PRISMA_HIDE_UPDATE_MESSAGE=1 node node_modules/prisma/build/index.js migrate deploy) > "$T/migrate${2:+.$2}" 2>&1; }
queue() { # <url>: the real pg-boss starts, makes a queue, sends and fetches a job
  (cd "$varde/apps/api" && URL=$1 node -e '
    const PgBoss = require("pg-boss");
    (async () => {
      const boss = new PgBoss({ connectionString: process.env.URL, schema: "pgboss", max: 2 });
      boss.on("error", (e) => { console.error(e.message); process.exit(1); });
      await boss.start();
      const name = "split-" + process.argv[1];
      await boss.createQueue(name);
      await boss.send(name, { id: 1 });
      const [job] = await boss.fetch(name);
      await boss.complete(name, job.id);
      await boss.stop({ graceful: false });
      console.log("job done");
    })().catch((e) => { console.error(e.message); process.exit(1); });' "$2") > "$T/queue.$2" 2>&1 && grep -qx 'job done' "$T/queue.$2"
}
split() { VARDE_DB_CONTAINER="$was" VARDE_DB_HOST=127.0.0.1 VARDE_MIGRATE_ENV="$T/migrate.env" bash "$sql/split-owner.sh" "$@" > "$T/out" 2>&1; }
rights() { # every owner and every grant in the database, sorted
  su "$1" varde <<'SQL' | sort
SELECT 'db', d.datdba::regrole, a.grantee::regrole, a.privilege_type FROM pg_database d, aclexplode(d.datacl) a WHERE d.datname = 'varde';
SELECT 'schema', n.nspname, n.nspowner::regrole, a.grantee::regrole, a.privilege_type FROM pg_namespace n LEFT JOIN LATERAL aclexplode(n.nspacl) a ON true WHERE n.nspname IN ('public', 'pgboss', 'varde_audit');
SELECT 'table', c.oid::regclass, c.relkind, c.relowner::regrole, a.grantee::regrole, a.privilege_type FROM pg_class c LEFT JOIN LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a ON true WHERE c.relnamespace IN ('public'::regnamespace, 'varde_audit'::regnamespace) AND c.relkind IN ('r', 'p', 'v', 'm', 'S');
SELECT 'index', c.oid::regclass, c.relowner::regrole FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'i';
SELECT 'function', p.oid::regprocedure, p.proowner::regrole, p.prosecdef, a.grantee::regrole, a.privilege_type FROM pg_proc p LEFT JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a ON true WHERE p.pronamespace IN ('public'::regnamespace, 'varde_audit'::regnamespace);
SELECT 'default', d.defaclrole::regrole, d.defaclnamespace, d.defaclobjtype, a.grantee::regrole, a.privilege_type FROM pg_default_acl d, aclexplode(d.defaclacl) a;
SELECT 'role', rolname, rolsuper, rolcreaterole, rolcreatedb, rolcanlogin, rolconnlimit FROM pg_roles WHERE rolname LIKE 'varde%';
SQL
}

start "$was" && start "$fresh" || { echo "FAIL containers"; exit 1; }
# ---- a new server, made beside the other one: bootstrap.sh, the migrations and the queue with the roles it wrote
new_server() {
  wait_for "$fresh"
  hba "$fresh" "$sql/pg_hba.varde.conf"
  VARDE_PSQL_CMD="docker exec -i $fresh psql -X -q -U postgres -v ON_ERROR_STOP=1" VARDE_CONFIG_DIR="$varde/config" VARDE_APP_ENV="$T/app.env" VARDE_BACKUP_ENV="$T/backup.env" \
    VARDE_MIGRATE_ENV="$T/new.env" VARDE_DB_HOST=127.0.0.1 VARDE_DB_PORT="$(port "$fresh")" bash "$sql/bootstrap.sh" > "$T/boot" 2>&1 && ok "bootstrap of a new server" || bad "bootstrap: $(cat "$T/boot")"
  migrate "$(sed -n 's/^DATABASE_URL=//p' "$T/new.env")" new && ok "all migrations as varde_migrator" || bad "fresh migrations: $(tail -5 "$T/migrate.new")"
  queue "$(sed -n 's/^DATABASE_URL=//p' "$T/app.env")" new && ok "the job queue installs itself into its own schema" || bad "queue on a new server: $(cat "$T/queue.new")"
  su "$fresh" varde < "$sql/varde-roles-check.sql" > "$T/check" 2>&1 && ok "rights check on the new server" || bad "check: $(cat "$T/check")"
  [ "$FAILS" -eq 0 ]
}
new_server > "$T/fresh.out" 2>&1 &
making=$!
wait_for "$was"

# ---- a server as it was before 1.1
su "$was" postgres < "$here/before-1.1.sql" > /dev/null && ok "roles and database as before 1.1" || bad "fixture"
sed 's/varde_app,varde_migrator,varde_backup/varde_app,varde_backup/' "$sql/pg_hba.varde.conf" > "$T/hba.old"
hba "$was" "$T/hba.old"
app="postgresql://varde_app:app-test@127.0.0.1:$(port "$was")/varde"

migrate "$app" && ok "migrations as varde_app, the old way" || bad "migrations: $(tail -5 "$T/migrate")"
queue "$app" before && ok "the job queue works before" || bad "queue before: $(cat "$T/queue.before")"
as "$was" varde_app app-test "INSERT INTO audit_log (who, what, at) VALUES ('test', 'old', now() - interval '13 months'), ('test', 'fresh', now()); INSERT INTO deletion_request (requested_by, reason, scope, scope_ref) VALUES ('test', 'test', 'client', '{}')" > /dev/null
# The hole itself, so that the refusals below mean something.
[ "$(as "$was" varde_app app-test "BEGIN; ALTER TABLE template_version DISABLE TRIGGER USER; UPDATE audit_log SET who = 'someone else'; ROLLBACK; SELECT 'could'")" = could ] && ok "before: the application can rewrite the journal and switch off triggers" || bad "the hole is not there before"
[ "$(as "$was" varde_app app-test "SELECT count(*) FROM audit_log WHERE who = 'test'")" = 2 ] && ok "rows are there" || bad "rows before"

# ---- a pg_hba without the two lines stops the script before anything is changed
docker exec "$was" sh -c 'cp $PGDATA/pg_hba.conf /tmp/keep; grep -v varde_app /tmp/keep > $PGDATA/pg_hba.conf'
split && bad "split with a foreign pg_hba" || { grep -q 'does not have the two lines' "$T/out" && [ "$(echo "SELECT count(*) FROM pg_roles WHERE rolname = 'varde_migrator'" | su "$was" postgres)" = 0 ] && ok "another pg_hba: refused, nothing changed" || bad "foreign hba: $(cat "$T/out")"; }
docker exec "$was" sh -c 'cat /tmp/keep > $PGDATA/pg_hba.conf'

# ---- a check that fails takes the whole step back
echo 'CREATE TABLE public.other (x int); ALTER TABLE public.other OWNER TO varde_backup; REVOKE ALL ON public.other FROM varde_app; CREATE ROLE other_role; GRANT other_role TO varde_app;' | su "$was" varde > /dev/null
split && bad "split with a role too many passed" || { grep -q 'varde_app is a member of other_role' "$T/out" && [ "$(echo "SELECT tableowner FROM pg_tables WHERE tablename = 'audit_log'" | su "$was" varde)" = varde_app ] && [ ! -e "$T/migrate.env" ] && ok "a right that is too wide: named, and nothing is changed" || bad "failed check: $(cat "$T/out")"; }
echo 'DROP TABLE public.other; DROP ROLE other_role;' | su "$was" varde > /dev/null

echo 'ALTER TABLE template_version DISABLE TRIGGER USER' | su "$was" varde
split && bad "split over a trigger that is switched off" || { grep -q 'trigger template_version_immutable on template_version is switched off' "$T/out" && ok "a trigger switched off before: named, nothing changed" || bad "switched off trigger: $(cat "$T/out")"; }
echo 'ALTER TABLE template_version ENABLE TRIGGER USER' | su "$was" varde
as "$was" varde_app app-test "CREATE FUNCTION pgboss.mine(x text) RETURNS boolean LANGUAGE sql AS 'SELECT true'; ALTER TABLE client ADD CONSTRAINT mine CHECK (pgboss.mine(name))" > /dev/null
split && bad "split over a constraint that runs the application's code" || { grep -q 'constraint mine on table client depends on pgboss.mine(text)' "$T/out" && ok "a constraint in public that runs code of pgboss: named, nothing changed" || bad "constraint: $(cat "$T/out")"; }
as "$was" varde_app app-test "ALTER TABLE client DROP CONSTRAINT mine; DROP FUNCTION pgboss.mine(text)" > /dev/null
# The statements break off before COMMIT: psql ends without an error, the script must not.
mkdir "$T/cut" && cp "$sql"/*.sql "$sql/split-owner.sh" "$T/cut" && sed "s/printf 'COMMIT.*'/true/" "$sql/split-owner.sh" > "$T/cut/split-owner.sh"
VARDE_DB_CONTAINER="$was" VARDE_MIGRATE_ENV="$T/migrate.env" bash "$T/cut/split-owner.sh" > "$T/out" 2>&1 && bad "a split without COMMIT passed" || { grep -q 'nothing was changed in the database' "$T/out" && [ ! -e "$T/migrate.env" ] && ok "without COMMIT it does not say it is done" || bad "no COMMIT: $(cat "$T/out")"; }
docker exec "$was" sh -c 'cat /tmp/keep > $PGDATA/pg_hba.conf'
mkdir "$T/part" && cp "$sql"/*.sql "$sql/split-owner.sh" "$T/part" && rm "$T/part/varde-roles-check.sql"
VARDE_DB_CONTAINER="$was" VARDE_MIGRATE_ENV="$T/migrate.env" bash "$T/part/split-owner.sh" > "$T/out" 2>&1 && bad "split without its check" || { grep -q 'varde-roles-check.sql is missing' "$T/out" && [ ! -e "$T/migrate.env" ] && ok "without the check there is no split" || bad "no check: $(cat "$T/out")"; }
# A run that was killed between writing pg_hba and loading it.
docker exec "$was" sh -c 'sed s/varde_app,varde_backup/varde_app,varde_migrator,varde_backup/ /tmp/keep > /tmp/half && cat /tmp/half > $PGDATA/pg_hba.conf'
echo 'CREATE TABLE public.by_hand (x int); CREATE TYPE public.by_hand_type AS (x int); GRANT CREATE ON DATABASE varde TO varde_app;' | su "$was" varde # a superuser's own table in public

# ---- the split, with the application at work
(for _ in $(seq 1 400); do echo "INSERT INTO audit_log (who, what) VALUES ('test', 'during');"; echo "SELECT pg_sleep(0.02);"; done) > "$T/work.sql"
PGPASSWORD=app-test docker exec -i -e PGPASSWORD "$was" psql -X -q -At -h 127.0.0.1 -U varde_app -d varde -v ON_ERROR_STOP=1 < "$T/work.sql" > "$T/work" 2>&1 &
work=$!
# A long transaction holds two tables, and must not lose its rows to the split.
: > "$T/out"
{
  echo "BEGIN; INSERT INTO client (slug, name) VALUES ('long', 'Long');"
  for _ in $(seq 1 300); do grep -q 'a table is in use, try 1' "$T/out" && break; sleep 0.2; done
  echo "INSERT INTO audit_log (who, what) VALUES ('test', 'long'); COMMIT;"
} | PGPASSWORD=app-test docker exec -i -e PGPASSWORD "$was" psql -X -q -At -h 127.0.0.1 -U varde_app -d varde -v ON_ERROR_STOP=1 > "$T/long" 2>&1 &
long=$!
sleep 1
split && [ "$(tail -1 "$T/out")" = 'split ok' ] && ok "split" || bad "split: $(cat "$T/out")"
wait "$work" && [ "$(as "$was" varde_app app-test "SELECT count(*) FROM audit_log WHERE what = 'during'")" = 400 ] && ok "an open connection of the application went on through it" || bad "work during the split: $(tail -3 "$T/work")"
wait "$long" && [ "$(as "$was" varde_app app-test "SELECT count(*) FROM audit_log WHERE what = 'long'")" = 1 ] && grep -q 'a table is in use, try 1' "$T/out" && ok "a long transaction was waited for, not broken off" || bad "long transaction: $(cat "$T/long" "$T/out")"
[ "$(echo "SELECT tableowner FROM pg_tables WHERE tablename = 'by_hand'" | su "$was" varde)" = varde_migrator ] && ok "a table made by hand in public goes along" || bad "by_hand"
as "$was" varde_app app-test "CREATE SCHEMA left_over" > /dev/null && bad "CREATE on the database is still there" || ok "a right to make schemas left from a restore is taken back"
echo 'DROP TABLE public.by_hand; DROP TYPE public.by_hand_type' | su "$was" varde
mode=$(stat -c %a "$T/migrate.env" 2> /dev/null || stat -f %Lp "$T/migrate.env")
pw=$(sed -n 's|^DATABASE_URL=postgresql://varde_migrator:\([0-9a-f]\{64\}\)@127.0.0.1:5432/varde$|\1|p' "$T/migrate.env")
[ "$mode" = 600 ] && [ -n "$pw" ] && [ "$(wc -l < "$T/migrate.env" | tr -d ' ')" = 1 ] && ok "migrate.env: 0600, the address of varde_migrator" || bad "migrate.env mode $mode"
grep -q "$pw" "$T/out" && bad "the password is printed" || ok "the password is not printed"
docker logs "$was" 2>&1 | grep -q "$pw" && bad "the password is in the server log" || ok "the password is not in the server log"
[ "$(docker exec "$was" grep -c 'varde_app,varde_migrator,varde_backup' /var/lib/postgresql/data/pg_hba.conf)" = 2 ] && ok "a pg_hba written but not loaded by an earlier run is loaded" || bad "pg_hba"
split && cmp -s <(docker exec "$was" grep -c '^host' /var/lib/postgresql/data/pg_hba.conf) <(docker exec "$was" sh -c 'grep -c "^host" /tmp/keep') && ok "a second run changes no line more" || bad "second run: $(cat "$T/out")"
pw=$(sed -n 's|.*varde_migrator:\([0-9a-f]*\)@.*|\1|p' "$T/migrate.env")
owner="postgresql://varde_migrator:$pw@127.0.0.1:$(port "$was")/varde"

# ---- what the application can and cannot do now
denied() { # <name> <sql>
  local answer
  answer=$(as "$was" varde_app app-test "$2") && bad "varde_app can: $1" || { grep -qE 'permission denied|must be owner|must be able to SET ROLE' <<< "$answer" && ok "refused: $1" || bad "$1: $answer"; }
}
denied "change a row of the journal" "UPDATE audit_log SET who = 'someone else'"
denied "change one column of it" "UPDATE audit_log SET details = '{}' WHERE what = 'fresh'"
denied "delete from it" "DELETE FROM audit_log"
denied "empty it" "TRUNCATE audit_log"
denied "overwrite by INSERT ... ON CONFLICT" "INSERT INTO audit_log (id, who, what) SELECT id, 'x', 'x' FROM audit_log LIMIT 1 ON CONFLICT (id) DO UPDATE SET who = 'x'"
denied "drop it" "DROP TABLE audit_log"
denied "put a view in its place" "ALTER TABLE audit_log RENAME TO audit_log_2"
denied "a trigger of its own on it" "CREATE TRIGGER t BEFORE INSERT ON audit_log EXECUTE FUNCTION client_kind_fixed()"
denied "a rule on it" "CREATE RULE r AS ON INSERT TO audit_log DO INSTEAD NOTHING"
denied "change the deletion journal" "UPDATE deletion_request SET reason = 'x'"
denied "delete from the deletion journal" "DELETE FROM deletion_request"
denied "delete tombstones" "DELETE FROM deletion_tombstone"
denied "delete participant tombstones" "DELETE FROM participant_tombstone"
denied "switch off the triggers of published surveys" "ALTER TABLE template_version DISABLE TRIGGER USER"
denied "replace a trigger function" "CREATE OR REPLACE FUNCTION template_version_immutable() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RETURN NEW; END'"
denied "replace the pruning function" "CREATE OR REPLACE FUNCTION audit_log_prune() RETURNS bigint LANGUAGE sql AS 'SELECT 0::bigint'"
denied "go round triggers as a replica" "SET session_replication_role = replica"
denied "a table in public" "CREATE TABLE public.x (x int)"
denied "a schema" "CREATE SCHEMA x"
denied "read the list of migrations" "SELECT * FROM _prisma_migrations"
denied "act as the owner" "SET ROLE varde_migrator"
# PostgreSQL answers this one with a warning and grants nothing.
denied "change the journal after a GRANT to itself" "GRANT UPDATE ON audit_log TO varde_app; UPDATE audit_log SET who = 'x'"
denied "the owner's defaults" "ALTER DEFAULT PRIVILEGES FOR ROLE varde_migrator GRANT ALL ON TABLES TO varde_app"
[ "$(as "$was" varde_app app-test "SELECT audit_log_prune()")" = 1 ] && [ "$(as "$was" varde_app app-test "SELECT string_agg(DISTINCT what, ',') FROM audit_log WHERE who = 'test'")" = during,fresh,long ] && ok "rows older than twelve months go through the function, fresh ones stay" || bad "prune"
[ "$(as "$was" varde_app app-test "BEGIN; SET search_path = pg_temp, public; CREATE TEMP TABLE audit_log (at timestamptz); INSERT INTO audit_log VALUES ('2020-01-01'); SELECT public.audit_log_prune(); ROLLBACK")" = 0 ] && ok "the function works on the real table only" || bad "prune through a temp table"
[ "$(as "$was" varde_app app-test "BEGIN; INSERT INTO client (slug, name) VALUES ('t', 'T'); UPDATE client SET name = 'U' WHERE slug = 't'; DELETE FROM client WHERE slug = 't'; ROLLBACK; SELECT 'works'")" = works ] && ok "ordinary rows as before" || bad "ordinary rows"
grep -q 'permission denied' <<< "$(as "$was" varde_backup backup-test "SELECT audit_log_prune()")" && ok "refused: varde_backup runs the function" || bad "varde_backup prunes"
[ "$(as "$was" varde_backup backup-test 'SELECT count(*) > 0 FROM audit_log')" = t ] && ok "varde_backup reads as before" || bad "varde_backup reads"
docker exec -e PGPASSWORD=backup-test "$was" sh -c 'pg_dump -h 127.0.0.1 -U varde_backup -Fc varde > /dev/null' 2> "$T/dump" && ok "pg_dump as varde_backup" || bad "pg_dump: $(cat "$T/dump")"
grep -q 'rejects connection' <<< "$(PGPASSWORD=$pw docker exec -e PGPASSWORD "$was" psql -X -h 127.0.0.1 -U varde_migrator -d postgres -c 'select 1' 2>&1)" && ok "varde_migrator over TCP: nowhere but varde" || bad "varde_migrator enters postgres"
queue "$app" after && ok "the job queue works after, with a new queue" || bad "queue after: $(cat "$T/queue.after")"

# ---- the next migration, run as deploy.sh does
migrate "$app" && bad "the application still runs migrations" || ok "the application runs no migrations any more"
migrate "$owner" && grep -q 'No pending migrations' "$T/migrate" && ok "migrate deploy as varde_migrator" || bad "migrate as owner: $(tail -5 "$T/migrate")"
as "$was" varde_migrator "$pw" "CREATE TABLE next_one (id serial PRIMARY KEY, x int)" > /dev/null
[ "$(as "$was" varde_app app-test "INSERT INTO next_one (x) VALUES (1); UPDATE next_one SET x = 2; SELECT x FROM next_one; DELETE FROM next_one")" = 2 ] && ok "a table of the next migration is open to the application by itself" || bad "next table"
[ "$(as "$was" varde_backup backup-test 'SELECT count(*) FROM next_one')" = 0 ] && ok "and to the backup" || bad "next table, backup"
as "$was" varde_migrator "$pw" "DROP TABLE next_one" > /dev/null

# ---- the rollback of this release: the version before writes over the journal itself, its down.sql lets it
down="$varde/apps/api/prisma/migrations/20261228120000_append_only_journals/down.sql"
su "$was" varde < "$down" > /dev/null && [ "$(as "$was" varde_app app-test "BEGIN; UPDATE audit_log SET details = '{}'; DELETE FROM audit_log WHERE at < '2020-01-01'; ROLLBACK; SELECT 'could'")" = could ] && ok "down.sql gives the version before its rights back" || bad "down.sql"
migrate "$owner" && split && ok "forward again" || bad "forward again: $(tail -3 "$T/migrate" "$T/out")"

# ---- the same rights as on a new server
wait "$making" || FAILS=$((FAILS + 1))
cat "$T/fresh.out"
rights "$was" > "$T/rights.was"
rights "$fresh" > "$T/rights.new"
[ "$(wc -l < "$T/rights.new")" -gt 200 ] && diff "$T/rights.was" "$T/rights.new" > "$T/diff" && ok "the split server and a new one give the same rights ($(wc -l < "$T/rights.new" | tr -d ' ') lines)" || bad "rights differ: $(head -20 "$T/diff")"

# ---- and back
split --undo && [ ! -e "$T/migrate.env" ] && [ "$(echo "SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND tableowner <> 'varde_app'" | su "$was" varde)" = 0 ] && [ "$(echo "SELECT count(*) FROM pg_roles WHERE rolname = 'varde_migrator'" | su "$was" varde)" = 0 ] && ok "--undo: one role again" || bad "undo: $(cat "$T/out")"
migrate "$app" && [ "$(as "$was" varde_app app-test 'SELECT audit_log_prune()')" = 0 ] && ok "after --undo the application migrates and prunes" || bad "after undo: $(tail -3 "$T/migrate")"
echo half > "$T/migrate.env" # an --undo that was killed after its COMMIT
split --undo && [ ! -e "$T/migrate.env" ] && ok "--undo again finishes what was left" || bad "second undo: $(cat "$T/out")"

# ---- the other order: the split before the migration, and a copy of that time brought back (infra/README.md §3.1)
su "$was" varde < "$down" > /dev/null || bad "down.sql before the split"
su "$was" varde < "$down" > /dev/null && ok "down.sql also after a migration that stopped half way" || bad "down.sql twice"
as "$was" varde_app app-test "CREATE FUNCTION pgboss.trap(x int) RETURNS boolean LANGUAGE plpgsql AS 'BEGIN IF (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) THEN ALTER ROLE varde_app SUPERUSER; END IF; RETURN true; END'; CREATE TABLE pgboss.bait (x int CHECK (pgboss.trap(x))); INSERT INTO pgboss.bait VALUES (1)" > /dev/null
docker exec "$was" sh -c 'pg_dump -U postgres -d varde -Fc > /tmp/before.dump'
docker exec "$was" sh -c 'cat /tmp/keep > $PGDATA/pg_hba.conf'
split && grep -q 'the journals are not closed yet' "$T/out" && ok "split before the migration: done, and it says what is left" || bad "early split: $(cat "$T/out")"
docker exec "$was" sh -c 'ls $PGDATA/pg_hba.conf.bak-* && grep -c varde_app,varde_migrator,varde_backup $PGDATA/pg_hba.conf' > "$T/hba" 2>&1 && [ "$(tail -1 "$T/hba")" = 2 ] && ok "pg_hba has the new role, a copy of the old file is kept" || bad "pg_hba: $(cat "$T/hba")"
[ "$(as "$was" varde_app app-test "BEGIN; UPDATE audit_log SET details = '{}'; DELETE FROM audit_log WHERE at < '2020-01-01'; ROLLBACK; SELECT 'could'")" = could ] && ok "the version before the migration works on" || bad "old version after the split"
owner="postgresql://varde_migrator:$(sed -n 's|.*varde_migrator:\([0-9a-f]*\)@.*|\1|p' "$T/migrate.env")@127.0.0.1:$(port "$was")/varde"
migrate "$owner" && denied "change the journal once the migration has come" "UPDATE audit_log SET who = 'x'" || bad "migration after the split: $(tail -3 "$T/migrate")"
rights "$was" | diff - "$T/rights.new" > "$T/diff" && ok "the same rights in this order too" || bad "rights differ: $(head "$T/diff")"

su "$was" postgres > "$T/back" 2>&1 <<'SQL' && su "$was" varde < "$sql/varde-db.sql" >> "$T/back" 2>&1 && ok "§3.1: old database aside, a fresh one" || bad "fresh database: $(cat "$T/back")"
ALTER DATABASE varde RENAME TO varde_old_test;
CREATE DATABASE varde OWNER varde_migrator;
REVOKE CONNECT ON DATABASE varde FROM PUBLIC;
GRANT CONNECT ON DATABASE varde TO varde_migrator, varde_app, varde_backup;
SQL
echo 'DROP EVENT TRIGGER varde_login; DROP SCHEMA varde_audit, pgboss CASCADE;' | su "$was" varde
docker exec -e PGOPTIONS='-c event_triggers=off' "$was" sh -c 'pg_restore -U postgres -d varde --exit-on-error --single-transaction -N pgboss /tmp/before.dump' > "$T/back" 2>&1 && [ "$(echo "SELECT rolsuper FROM pg_roles WHERE rolname = 'varde_app'" | su "$was" postgres)" = f ] && ok "the copy is back, nothing of the application ran as a superuser" || bad "restore: $(cat "$T/back")"
split && ok "split after the restore of a copy from before 1.1" || bad "split after restore: $(cat "$T/out")"
owner="postgresql://varde_migrator:$(sed -n 's|.*varde_migrator:\([0-9a-f]*\)@.*|\1|p' "$T/migrate.env")@127.0.0.1:$(port "$was")/varde"
migrate "$owner" && queue "$app" back && ok "the next deploy migrates it, the queue installs itself" || bad "after the restore: $(tail -3 "$T/migrate" "$T/queue.back")"
rights "$was" | diff - "$T/rights.new" > "$T/diff" && ok "and the rights are those of a new server" || bad "rights differ: $(head "$T/diff")"
split --undo && grep -q 'it stays, and cannot sign in' "$T/out" && [ "$(echo "SELECT rolcanlogin FROM pg_roles WHERE rolname = 'varde_migrator'" | su "$was" postgres)" = f ] && ok "--undo while the old database is still there" || bad "undo with an old database: $(cat "$T/out")"
split && [ "$(tail -1 "$T/out")" = 'split ok' ] && ok "and split once more" || bad "split after undo: $(cat "$T/out")"

echo "split-owner: $FAILS failed"
[ "$FAILS" -eq 0 ]
