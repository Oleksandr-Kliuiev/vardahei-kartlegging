-- Who may do what in the database varde (IMPROVEMENT-PLAN 1.1). Superuser, changes nothing; fails with one line for
-- every right that is too wide or missing. Before migration 20261228120000_append_only_journals the version that runs
-- still changes rows of AuditLog: then the journals are not checked, and a notice says so. Run by split-owner.sh before
-- its COMMIT, by the tests, and by hand:
--   docker exec -i atlas-db-1 sh -c 'exec psql -X -q -U "${POSTGRES_USER:-postgres}" -d varde' < varde-roles-check.sql
\set ON_ERROR_STOP on
DO $$
DECLARE
  journals constant regclass[] := ARRAY['public.audit_log', 'public.deletion_request', 'public.deletion_tombstone',
    'public.participant_tombstone']::regclass[];
  closed constant boolean := to_regprocedure('public.audit_log_prune()') IS NOT NULL;
  wrong text;
BEGIN
  SELECT string_agg(line, E'\n' ORDER BY line) INTO wrong FROM (
    SELECT format('varde_app owns %s', c.oid::regclass) AS line FROM pg_class c
     WHERE c.relowner = 'varde_app'::regrole AND c.relnamespace NOT IN ('pgboss'::regnamespace, 'pg_toast'::regnamespace)
    UNION ALL SELECT format('varde_app owns %s', p.oid::regprocedure) FROM pg_proc p
     WHERE p.proowner = 'varde_app'::regrole AND p.pronamespace <> 'pgboss'::regnamespace
    -- In public nobody but the migrator: what a superuser made by hand is taken over by split-owner.sh.
    UNION ALL SELECT format('%s owns %s', c.relowner::regrole, c.oid::regclass) FROM pg_class c
     WHERE c.relnamespace = 'public'::regnamespace AND c.relowner NOT IN ('varde_migrator'::regrole, 'varde_app'::regrole)
       AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e')
    UNION ALL SELECT format('%s owns %s', p.proowner::regrole, p.oid::regprocedure) FROM pg_proc p
     WHERE p.pronamespace = 'public'::regnamespace AND p.proowner NOT IN ('varde_migrator'::regrole, 'varde_app'::regrole)
       AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
    -- Left from the time the application could do it: a trigger switched off, or one that runs its code; a rule.
    UNION ALL SELECT format('trigger %s on %s is switched off or changed', t.tgname, t.tgrelid::regclass)
      FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
     WHERE c.relnamespace = 'public'::regnamespace AND t.tgenabled <> 'O'
    UNION ALL SELECT format('trigger %s on %s runs %s', t.tgname, t.tgrelid::regclass, t.tgfoid::regprocedure)
      FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_proc p ON p.oid = t.tgfoid
     WHERE c.relnamespace = 'public'::regnamespace AND NOT t.tgisinternal AND p.pronamespace <> 'public'::regnamespace
    UNION ALL SELECT format('%s depends on %s', pg_describe_object(d.classid, d.objid, 0), p.oid::regprocedure)
      FROM pg_depend d JOIN pg_proc p ON d.refclassid = 'pg_proc'::regclass AND p.oid = d.refobjid
     WHERE p.pronamespace = 'pgboss'::regnamespace
       AND (SELECT i.schema FROM pg_identify_object(d.classid, d.objid, 0) i) IS DISTINCT FROM 'pgboss'
    UNION ALL SELECT format('rule %s on %s', w.rulename, w.ev_class::regclass)
      FROM pg_rewrite w JOIN pg_class c ON c.oid = w.ev_class
     WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
    UNION ALL SELECT format('varde_app owns schema %s', n.nspname) FROM pg_namespace n
     WHERE n.nspowner = 'varde_app'::regrole AND n.nspname <> 'pgboss'
    UNION ALL SELECT 'varde_app owns the database' FROM pg_database d
     WHERE d.datname = current_database() AND d.datdba = 'varde_app'::regrole
    UNION ALL SELECT 'varde_app may create schemas' WHERE has_database_privilege('varde_app', current_database(), 'CREATE')
    UNION ALL SELECT format('varde_app may create in %s', n.nspname) FROM pg_namespace n
     WHERE n.nspname IN ('public', 'varde_audit') AND has_schema_privilege('varde_app', n.oid, 'CREATE')
    UNION ALL SELECT format('varde_app is a member of %s', r.rolname) FROM pg_roles r
     WHERE r.rolname <> 'varde_app' AND pg_has_role('varde_app', r.oid, 'MEMBER')
    UNION ALL SELECT format('%s is more than a plain role', r.rolname) FROM pg_roles r
     WHERE r.rolname IN ('varde_app', 'varde_migrator', 'varde_backup')
       AND (r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls)
    UNION ALL SELECT format('varde_app may change or empty %s', j) FROM unnest(journals) j
     WHERE closed
       AND (has_table_privilege('varde_app', j, 'UPDATE, DELETE, TRUNCATE') OR has_any_column_privilege('varde_app', j, 'UPDATE'))
    UNION ALL SELECT format('%s may write in varde_audit.connection_log', r.rolname) FROM pg_roles r
     WHERE r.rolname IN ('varde_app', 'varde_migrator', 'varde_backup')
       AND (has_table_privilege(r.oid, 'varde_audit.connection_log', 'INSERT, UPDATE, DELETE, TRUNCATE')
         OR has_any_column_privilege(r.oid, 'varde_audit.connection_log', 'INSERT, UPDATE'))
    UNION ALL SELECT format('varde_app cannot read and add to %s', j) FROM unnest(journals) j
     WHERE NOT (has_table_privilege('varde_app', j, 'SELECT') AND has_table_privilege('varde_app', j, 'INSERT'))
    UNION ALL SELECT 'varde_app reaches the list of migrations'
     WHERE has_table_privilege('varde_app', 'public._prisma_migrations', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
    UNION ALL SELECT format('varde_app may empty, reference, hook or maintain %s', c.oid::regclass) FROM pg_class c
     WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
       AND has_table_privilege('varde_app', c.oid, 'TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
    UNION ALL SELECT format('varde_app cannot work in %s', c.oid::regclass) FROM pg_class c
     WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
       AND c.oid <> ALL (journals::oid[]) AND c.oid <> 'public._prisma_migrations'::regclass
       AND NOT (has_table_privilege('varde_app', c.oid, 'SELECT') AND has_table_privilege('varde_app', c.oid, 'INSERT')
         AND has_table_privilege('varde_app', c.oid, 'UPDATE') AND has_table_privilege('varde_app', c.oid, 'DELETE'))
    UNION ALL SELECT 'varde_app cannot run audit_log_prune()'
     WHERE CASE WHEN closed THEN NOT has_function_privilege('varde_app', 'public.audit_log_prune()', 'EXECUTE') END
    UNION ALL SELECT 'varde_backup may run audit_log_prune()'
     WHERE CASE WHEN closed THEN has_function_privilege('varde_backup', 'public.audit_log_prune()', 'EXECUTE') END
    UNION ALL SELECT format('varde_backup cannot read %s', c.oid::regclass) FROM pg_class c
     WHERE c.relnamespace IN ('public'::regnamespace, 'pgboss'::regnamespace) AND c.relkind IN ('r', 'p')
       AND NOT has_table_privilege('varde_backup', c.oid, 'SELECT')
    UNION ALL SELECT format('varde_backup may change %s', c.oid::regclass) FROM pg_class c
     WHERE c.relnamespace IN ('public'::regnamespace, 'pgboss'::regnamespace) AND c.relkind IN ('r', 'p')
       AND has_table_privilege('varde_backup', c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE')
  ) found;
  IF wrong IS NOT NULL THEN
    RAISE EXCEPTION E'rights in %:\n%', current_database(), wrong;
  END IF;
  IF NOT closed THEN
    RAISE NOTICE 'the journals are not closed yet: that comes with migration 20261228120000_append_only_journals';
  END IF;
END
$$;
