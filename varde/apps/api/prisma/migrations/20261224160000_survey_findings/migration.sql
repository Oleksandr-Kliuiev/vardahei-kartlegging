-- The findings a survey carries itself (2.44) are rules of its version, and go with the survey when it is deleted
-- whole: the same way through as for its published versions (20261214120000_survey_delete). Inside that transaction
-- only a rule of a version can go (`<survey>.v<n>.<question>.<finding>`); a rule of a family never does.
CREATE OR REPLACE FUNCTION "finding_rule_immutable"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND coalesce(current_setting('varde.slett_skjema', true), '') = 'on'
     AND OLD."key" ~ '\.v[1-9][0-9]*\.[a-z0-9_]+\.f[1-9][0-9]*$' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'finding_rule_immutable: % version % never changes; save a new version', OLD."key", OLD."version"
    USING ERRCODE = 'restrict_violation';
END
$$;
