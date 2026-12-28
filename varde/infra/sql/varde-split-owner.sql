SET log_statement = 'none';
SET log_min_error_statement = 'panic';
SET log_min_duration_statement = -1;
SET pg_stat_statements.track_utility = off;
-- The tables of a database set up before IMPROVEMENT-PLAN 1.1 leave the application (split-owner.sh runs this as a
-- superuser in the database varde, followed by varde-roles-check.sql and COMMIT, so a failed check changes nothing).
-- Before: varde_app owns the database and everything in public, so it could switch off a trigger or rewrite AuditLog.
-- After: varde_migrator owns them and signs in only for `migrate deploy`; varde_app reads and writes rows, adds to
-- the journals, and keeps pgboss, whose tables the job queue makes itself. Safe to run again, and in any order with
-- the deploy: as long as migration 20261228120000_append_only_journals is not there, the version that runs still
-- changes rows of AuditLog and keeps the right to; the migration, run by the new owner, takes it away.
-- psql variable migrator_pw comes on stdin, never in argv; the SET lines keep it out of the server log.
\set ON_ERROR_STOP on
BEGIN;
-- Every table is locked for a moment. Shorter than deadlock_timeout (1 s): when the application holds a table, this
-- step gives way and is tried again; after a second PostgreSQL could choose the application's transaction instead.
SET LOCAL lock_timeout = '800ms';
SELECT NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'varde_migrator') AS missing \gset
\if :missing
CREATE ROLE varde_migrator;
\endif
ALTER ROLE varde_migrator LOGIN CONNECTION LIMIT 3 PASSWORD :'migrator_pw';
ALTER DATABASE :"DBNAME" OWNER TO varde_migrator;
GRANT CONNECT ON DATABASE :"DBNAME" TO varde_migrator, varde_app, varde_backup;
-- Given for the first start of an older version after a restore (infra/README.md §3.1), and never to stay.
REVOKE CREATE ON DATABASE :"DBNAME" FROM varde_app;

DO $$
DECLARE
  step text;
BEGIN
  FOR step IN
    -- Whoever owns it now: a table made by hand belongs to the superuser. A sequence of a column goes with its table.
    SELECT format('ALTER %s %s OWNER TO varde_migrator',
        CASE c.relkind WHEN 'S' THEN 'SEQUENCE' WHEN 'v' THEN 'VIEW' WHEN 'm' THEN 'MATERIALIZED VIEW' ELSE 'TABLE' END,
        c.oid::regclass)
      FROM pg_class c
     WHERE c.relnamespace = 'public'::regnamespace AND c.relowner <> 'varde_migrator'::regrole
       AND c.relkind IN ('r', 'p', 'f', 'S', 'v', 'm')
       AND NOT EXISTS (SELECT FROM pg_depend d
                        WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype IN ('a', 'i', 'e'))
    UNION ALL
    SELECT format('ALTER ROUTINE %s OWNER TO varde_migrator', p.oid::regprocedure)
      FROM pg_proc p
     WHERE p.pronamespace = 'public'::regnamespace AND p.proowner <> 'varde_migrator'::regrole
       AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
    UNION ALL
    SELECT format('ALTER TYPE %s OWNER TO varde_migrator', t.oid::regtype)
      FROM pg_type t
     WHERE t.typnamespace = 'public'::regnamespace AND t.typowner <> 'varde_migrator'::regrole
       AND (t.typtype IN ('e', 'd', 'r') OR EXISTS (SELECT FROM pg_class c WHERE c.oid = t.typrelid AND c.relkind = 'c'))
       AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.classid = 'pg_type'::regclass AND d.objid = t.oid AND d.deptype = 'e')
  LOOP
    EXECUTE step;
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA public TO varde_app, varde_backup;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM varde_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO varde_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO varde_app;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO varde_backup;
REVOKE ALL ON public._prisma_migrations FROM varde_app;
DO $$
BEGIN
  IF to_regprocedure('public.audit_log_prune()') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.audit_log_prune() TO varde_app;
    REVOKE UPDATE, DELETE ON public.audit_log, public.deletion_request, public.deletion_tombstone,
      public.participant_tombstone FROM varde_app;
  END IF;
END
$$;
-- What the next migrations create: the same lines as in varde-db.sql.
ALTER DEFAULT PRIVILEGES FOR ROLE varde_migrator GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO varde_app;
ALTER DEFAULT PRIVILEGES FOR ROLE varde_migrator GRANT USAGE, SELECT ON SEQUENCES TO varde_app;
ALTER DEFAULT PRIVILEGES FOR ROLE varde_migrator GRANT USAGE ON SCHEMAS TO varde_app;
ALTER DEFAULT PRIVILEGES FOR ROLE varde_migrator GRANT SELECT ON TABLES TO varde_backup;
ALTER DEFAULT PRIVILEGES FOR ROLE varde_migrator GRANT SELECT ON SEQUENCES TO varde_backup;
ALTER DEFAULT PRIVILEGES FOR ROLE varde_migrator GRANT USAGE ON SCHEMAS TO varde_backup;
