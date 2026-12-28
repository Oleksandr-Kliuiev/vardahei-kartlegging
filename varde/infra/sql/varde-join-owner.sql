-- The way back from varde-split-owner.sql (split-owner.sh --undo): varde_app owns the tables again, as before
-- IMPROVEMENT-PLAN 1.1, and varde_migrator is gone. Superuser, in the database varde.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '800ms'; -- as in varde-split-owner.sql
-- Everything varde_migrator owns in this database, and the database itself.
REASSIGN OWNED BY varde_migrator TO varde_app;
-- What is left of it here: its default privileges and its grants.
DROP OWNED BY varde_migrator;
GRANT ALL ON ALL TABLES IN SCHEMA public TO varde_app;
DO $$
BEGIN
  DROP ROLE varde_migrator;
EXCEPTION WHEN dependent_objects_still_exist THEN
  -- An older database put aside by a restore (infra/README.md §3.1) still belongs to it.
  ALTER ROLE varde_migrator NOLOGIN PASSWORD NULL;
  RAISE NOTICE 'varde_migrator still owns something in another database: it stays, and cannot sign in';
END
$$;
COMMIT;
\echo committed
