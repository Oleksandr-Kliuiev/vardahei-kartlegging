-- The version before this one changes and deletes rows of AuditLog itself, so its right to do so comes back.
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'varde_app') THEN
    GRANT UPDATE, DELETE ON "audit_log" TO varde_app;
  END IF;
END
$$;
-- IF EXISTS: the way back from a migration that stopped half way, too.
DROP FUNCTION IF EXISTS "audit_log_prune"();
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261228120000_append_only_journals';
