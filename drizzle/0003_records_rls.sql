-- Hand-written: grants, row level security and guards for the tables and columns added in 0002.
-- Not granted to keystone_app on purpose: credential, account_token, worker_state, system_setting (and auth_session, see 0001).

-- The connecting role must be able to switch to keystone_app. From Postgres 16 that is a separate option on the
-- membership, and a managed owner such as Neon's is not a superuser. INHERIT FALSE keeps the switch explicit.
DO $$ BEGIN
  IF current_setting('server_version_num')::int >= 160000 THEN
    EXECUTE format('GRANT keystone_app TO %I WITH SET TRUE, INHERIT FALSE', current_user);
  ELSE
    EXECUTE format('GRANT keystone_app TO %I', current_user);
  END IF;
  SET LOCAL ROLE keystone_app;
  RESET ROLE;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE EXCEPTION 'This role cannot switch to keystone_app. Have an administrator run: GRANT keystone_app TO <this role> WITH SET TRUE, INHERIT FALSE';
END $$;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON learner_placement, learner_revision, idempotency_key, safety_contact TO keystone_app;
--> statement-breakpoint
ALTER TABLE learner_placement ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE learner_revision ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE idempotency_key ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE safety_contact ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY learner_placement_read ON learner_placement FOR SELECT USING (ks_can_see_student(school_id, student_id));
--> statement-breakpoint
CREATE POLICY learner_placement_write ON learner_placement FOR ALL
  USING (school_id = ks_school() AND ks_system()) WITH CHECK (school_id = ks_school() AND ks_system());
--> statement-breakpoint
CREATE POLICY learner_revision_system ON learner_revision FOR ALL
  USING (school_id = ks_school() AND ks_system()) WITH CHECK (school_id = ks_school() AND ks_system());
--> statement-breakpoint
CREATE POLICY idempotency_key_system ON idempotency_key FOR ALL
  USING (school_id = ks_school() AND ks_system()) WITH CHECK (school_id = ks_school() AND ks_system());
--> statement-breakpoint
CREATE POLICY safety_contact_read ON safety_contact FOR SELECT
  USING (school_id = ks_school() AND (ks_admin() OR coalesce(ks_role() = 'safety', false)));
--> statement-breakpoint
CREATE POLICY safety_contact_write ON safety_contact FOR ALL
  USING (school_id = ks_school() AND ks_admin()) WITH CHECK (school_id = ks_school() AND ks_admin());
--> statement-breakpoint
-- Same rule as before, with the server's own access tested first: it is by far the most common reader, and the other
-- branches run a membership lookup for every row.
CREATE OR REPLACE FUNCTION ks_can_see_student(school text, student text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN ks_system() THEN coalesce(school = ks_school(), false)
    ELSE ks_self(school, student) OR ks_staff_of(school, student) END
$$;
--> statement-breakpoint
DROP POLICY app_user_read ON app_user;
--> statement-breakpoint
CREATE POLICY app_user_read ON app_user FOR SELECT USING (
  CASE WHEN ks_system() THEN EXISTS (SELECT 1 FROM membership m WHERE m.user_id = app_user.id AND m.school_id = ks_school())
  ELSE (id = ks_user() AND ks_role() IS NOT NULL)
    OR ks_teaches_student(id)
    OR (ks_admin() AND EXISTS (SELECT 1 FROM membership m WHERE m.user_id = app_user.id AND m.school_id = ks_school()))
    OR EXISTS (SELECT 1 FROM safety_case c WHERE c.student_id = app_user.id AND c.school_id = ks_school()) END);
--> statement-breakpoint
-- Checked at commit, so a learner's sessions and messages can be removed in either order without orphaning one.
ALTER TABLE tutor_message ALTER CONSTRAINT tutor_message_session_id_learning_session_id_fk DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
-- A result, once shown, is a receipt: neither it nor the answers behind it can change.
CREATE FUNCTION ks_guard_session_result() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.result IS NOT NULL AND (NEW.result, NEW.answers, NEW.unsure, NEW.item_keys, NEW.form, NEW.observations)
     IS DISTINCT FROM (OLD.result, OLD.answers, OLD.unsure, OLD.item_keys, OLD.form, OLD.observations) THEN
    RAISE EXCEPTION 'learning session % already has a result', OLD.id USING ERRCODE = '23000';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER learning_session_result_frozen BEFORE UPDATE ON learning_session
  FOR EACH ROW EXECUTE FUNCTION ks_guard_session_result();
--> statement-breakpoint
-- Verified deletion ends every way to sign in, also when the account itself has to stay for a safety case.
CREATE OR REPLACE FUNCTION ks_revoke_sign_in(student text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT ks_system() OR ks_school() IS NULL THEN RAISE EXCEPTION 'system context required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM membership WHERE user_id = student AND school_id = ks_school()) THEN RETURN; END IF;
  DELETE FROM auth_session WHERE user_id = student AND (school_id = ks_school() OR school_id IS NULL);
  IF NOT EXISTS (SELECT 1 FROM membership WHERE user_id = student AND school_id <> ks_school()) THEN
    DELETE FROM credential WHERE user_id = student;
    DELETE FROM account_token WHERE user_id = student;
  END IF;
END $$;
