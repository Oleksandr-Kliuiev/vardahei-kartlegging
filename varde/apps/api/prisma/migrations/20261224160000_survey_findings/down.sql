-- Back to rules that never go. The code before 2.44 knows nothing of rules that belong to one version, and this step
-- cannot make a survey that carries findings into one it can read. So before going back:
--   * a rule of a version that reads the figures of the whole family (a new version of the security survey) would be
--     counted in every round of it: such rules go here, with their words for the client. What they found in rounds
--     that are closed is then not shown; the finding itself still stands in the survey;
--   * the other rules read figures of their own version only: they stay, and find nothing in other rounds;
--   * the code before 2.44 sends the content of a survey to the phone as it is, also its findings, and refuses to open
--     such a version in the workshop: close the open rounds of surveys that carry findings first.
DO $$
BEGIN
  PERFORM set_config('varde.slett_skjema', 'on', true);
  DELETE FROM "finding_client_text" WHERE "rule_key" IN (
    SELECT "key" FROM "finding_rule"
    WHERE "key" ~ '\.v[1-9][0-9]*\.[a-z0-9_]+\.f[1-9][0-9]*$'
      AND "definition"->>'metric_key' NOT LIKE 'auto.%'
  );
  DELETE FROM "finding_rule"
  WHERE "key" ~ '\.v[1-9][0-9]*\.[a-z0-9_]+\.f[1-9][0-9]*$'
    AND "definition"->>'metric_key' NOT LIKE 'auto.%';
  PERFORM set_config('varde.slett_skjema', 'off', true);
END
$$;
CREATE OR REPLACE FUNCTION "finding_rule_immutable"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'finding_rule_immutable: % version % never changes; save a new version', OLD."key", OLD."version"
    USING ERRCODE = 'restrict_violation';
END
$$;
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261224160000_survey_findings';
