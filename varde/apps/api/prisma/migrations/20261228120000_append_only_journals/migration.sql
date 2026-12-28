-- The journals can only grow (IMPROVEMENT-PLAN 1.1). The running application signs in as varde_app, which writes and
-- reads rows of AuditLog and of the deletion journal and can neither change nor delete them; nor can it touch the
-- list of migrations. Old AuditLog rows go through this function only: twelve months are fixed here, as in
-- varde_audit.prune(), so that the application cannot choose what goes (config/retention.json says the same).
CREATE FUNCTION "audit_log_prune"() RETURNS bigint
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  removed bigint;
BEGIN
  DELETE FROM public.audit_log WHERE at < now() - interval '12 months';
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END
$$;
REVOKE EXECUTE ON FUNCTION "audit_log_prune"() FROM PUBLIC;

-- The roles exist in production and in a database made by infra/sql, not in a developer's own. As long as varde_app
-- still owns the tables (before infra/sql/split-owner.sh) nothing is taken from it: an owner without DELETE could not
-- run the function either.
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'varde_app') THEN
    GRANT EXECUTE ON FUNCTION "audit_log_prune"() TO varde_app;
    IF (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = 'public.audit_log'::regclass) <> 'varde_app' THEN
      REVOKE UPDATE, DELETE, TRUNCATE ON "audit_log", "deletion_request", "deletion_tombstone",
        "participant_tombstone" FROM varde_app;
      REVOKE ALL ON "_prisma_migrations" FROM varde_app;
    END IF;
  END IF;
END
$$;
