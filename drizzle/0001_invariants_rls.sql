-- Hand-written: invariants the table definitions cannot express, and row level security.
-- drizzle-kit does not track anything in this file. A new table holding tenant data needs its own
-- ENABLE ROW LEVEL SECURITY, policies and grant in a later custom migration (tests/db checks this).

-- ---------------------------------------------------------------------------
-- Append-only and frozen records
-- ---------------------------------------------------------------------------
CREATE FUNCTION ks_reject_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% on % is not allowed: rows are append-only', TG_OP, TG_TABLE_NAME USING ERRCODE = '23000';
END $$;
--> statement-breakpoint
CREATE TRIGGER progress_evidence_no_update BEFORE UPDATE ON progress_evidence
  FOR EACH ROW EXECUTE FUNCTION ks_reject_change();
--> statement-breakpoint
CREATE TRIGGER audit_event_no_update BEFORE UPDATE ON audit_event
  FOR EACH ROW EXECUTE FUNCTION ks_reject_change();
--> statement-breakpoint
CREATE FUNCTION ks_guard_audit_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.audit_purge', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'audit_event rows can only be removed by the retention job' USING ERRCODE = '23000';
  END IF;
  RETURN OLD;
END $$;
--> statement-breakpoint
CREATE TRIGGER audit_event_no_delete BEFORE DELETE ON audit_event
  FOR EACH ROW EXECUTE FUNCTION ks_guard_audit_delete();
--> statement-breakpoint
CREATE FUNCTION ks_guard_submitted_attempt() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'submitted' THEN
    RAISE EXCEPTION 'attempt % is already submitted', OLD.id USING ERRCODE = '23000';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER attempt_frozen_after_submit BEFORE UPDATE ON attempt
  FOR EACH ROW EXECUTE FUNCTION ks_guard_submitted_attempt();
--> statement-breakpoint
CREATE FUNCTION ks_guard_submitted_attempt_child() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE attempt_status text;
BEGIN
  -- Locks the attempt so a response cannot slip in while submit is scoring.
  SELECT status INTO attempt_status FROM attempt WHERE id = NEW.attempt_id FOR SHARE;
  IF attempt_status = 'submitted' THEN
    RAISE EXCEPTION 'attempt % is already submitted', NEW.attempt_id USING ERRCODE = '23000';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER attempt_item_frozen BEFORE INSERT OR UPDATE ON attempt_item
  FOR EACH ROW EXECUTE FUNCTION ks_guard_submitted_attempt_child();
--> statement-breakpoint
CREATE TRIGGER item_response_frozen BEFORE INSERT OR UPDATE ON item_response
  FOR EACH ROW EXECUTE FUNCTION ks_guard_submitted_attempt_child();
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- Published curriculum is immutable
-- ---------------------------------------------------------------------------
CREATE FUNCTION ks_guard_release() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'draft' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  -- Allowed after publish: retiring, and clearing published_by when that person is deleted.
  IF TG_OP = 'UPDATE'
     AND (to_jsonb(NEW) - '{status,updated_at,published_by}'::text[]) = (to_jsonb(OLD) - '{status,updated_at,published_by}'::text[])
     AND (NEW.status = OLD.status OR (OLD.status = 'published' AND NEW.status = 'retired'))
     AND (NEW.published_by IS NULL OR NEW.published_by IS NOT DISTINCT FROM OLD.published_by) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'curriculum release % is published and immutable', OLD.id USING ERRCODE = '23000';
END $$;
--> statement-breakpoint
CREATE TRIGGER curriculum_release_immutable BEFORE UPDATE OR DELETE ON curriculum_release
  FOR EACH ROW EXECUTE FUNCTION ks_guard_release();
--> statement-breakpoint
CREATE FUNCTION ks_guard_release_content() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  rec jsonb := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  release text;
  release_status text;
BEGIN
  IF TG_TABLE_NAME IN ('skill_version', 'item_version', 'prerequisite_edge', 'misconception') THEN
    release := rec ->> 'release_id';
  ELSIF TG_TABLE_NAME = 'skill_standard' THEN
    SELECT release_id INTO release FROM skill_version WHERE id = rec ->> 'skill_version_id';
  ELSE
    SELECT release_id INTO release FROM item_version WHERE id = rec ->> 'item_version_id';
  END IF;
  SELECT status INTO release_status FROM curriculum_release WHERE id = release;

  IF release_status IS NOT NULL AND release_status <> 'draft' THEN
    -- A confusing or leaking item may be retired without touching what learners were shown.
    IF TG_OP = 'UPDATE' AND TG_TABLE_NAME = 'item_version' THEN
      IF to_jsonb(NEW) - 'status' = to_jsonb(OLD) - 'status' AND to_jsonb(NEW) ->> 'status' = 'retired' THEN
        RETURN NEW;
      END IF;
    END IF;
    RAISE EXCEPTION '% belongs to a published release and is immutable', TG_TABLE_NAME USING ERRCODE = '23000';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER skill_version_immutable BEFORE INSERT OR UPDATE OR DELETE ON skill_version
  FOR EACH ROW EXECUTE FUNCTION ks_guard_release_content();
--> statement-breakpoint
CREATE TRIGGER item_version_immutable BEFORE INSERT OR UPDATE OR DELETE ON item_version
  FOR EACH ROW EXECUTE FUNCTION ks_guard_release_content();
--> statement-breakpoint
CREATE TRIGGER item_answer_key_immutable BEFORE INSERT OR UPDATE OR DELETE ON item_answer_key
  FOR EACH ROW EXECUTE FUNCTION ks_guard_release_content();
--> statement-breakpoint
CREATE TRIGGER prerequisite_edge_immutable BEFORE INSERT OR UPDATE OR DELETE ON prerequisite_edge
  FOR EACH ROW EXECUTE FUNCTION ks_guard_release_content();
--> statement-breakpoint
CREATE TRIGGER skill_standard_immutable BEFORE INSERT OR UPDATE OR DELETE ON skill_standard
  FOR EACH ROW EXECUTE FUNCTION ks_guard_release_content();
--> statement-breakpoint
CREATE TRIGGER misconception_immutable BEFORE INSERT OR UPDATE OR DELETE ON misconception
  FOR EACH ROW EXECUTE FUNCTION ks_guard_release_content();
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- Hard prerequisites stay acyclic (self-edges are a CHECK constraint)
-- ---------------------------------------------------------------------------
CREATE FUNCTION ks_guard_prerequisite_cycle() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kind <> 'hard' OR NEW.skill_version_id = NEW.prerequisite_skill_version_id THEN RETURN NEW; END IF;
  -- Serialize edge writes per release so two transactions cannot close a cycle together.
  PERFORM 1 FROM curriculum_release WHERE id = NEW.release_id FOR UPDATE;
  IF EXISTS (
    WITH RECURSIVE upstream(id) AS (
      SELECT NEW.prerequisite_skill_version_id
      UNION
      SELECT e.prerequisite_skill_version_id FROM prerequisite_edge e
        JOIN upstream u ON e.skill_version_id = u.id WHERE e.kind = 'hard'
    )
    SELECT 1 FROM upstream WHERE id = NEW.skill_version_id
  ) THEN
    RAISE EXCEPTION 'prerequisite edge would create a cycle' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER prerequisite_edge_acyclic BEFORE INSERT OR UPDATE ON prerequisite_edge
  FOR EACH ROW EXECUTE FUNCTION ks_guard_prerequisite_cycle();
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- Row level security
-- Context is set per transaction by src/db/tenant.ts: app.school_id, app.user_id, app.system.
-- The role of a person is read from membership, never taken from the caller.
-- ---------------------------------------------------------------------------
DO $$ BEGIN
  CREATE ROLE keystone_app NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  EXECUTE format('GRANT keystone_app TO %I', current_user);
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Could not grant keystone_app to %; grant it manually', current_user;
END $$;
--> statement-breakpoint
CREATE FUNCTION ks_school() RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('app.school_id', true), '') $$;
--> statement-breakpoint
CREATE FUNCTION ks_user() RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('app.user_id', true), '') $$;
--> statement-breakpoint
CREATE FUNCTION ks_system() RETURNS boolean LANGUAGE sql STABLE AS
  $$ SELECT coalesce(current_setting('app.system', true) = 'on', false) $$;
--> statement-breakpoint
-- SECURITY DEFINER: these read membership and enrollment without recursing into their policies.
CREATE FUNCTION ks_role() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
  $$ SELECT role FROM membership WHERE school_id = ks_school() AND user_id = ks_user() AND status = 'active' $$;
--> statement-breakpoint
CREATE FUNCTION ks_admin() RETURNS boolean LANGUAGE sql STABLE AS
  $$ SELECT ks_system() OR coalesce(ks_role() = 'school_admin', false) $$;
--> statement-breakpoint
CREATE FUNCTION ks_teaches_class(classroom text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(ks_role() = 'teacher', false) AND EXISTS (
    SELECT 1 FROM enrollment WHERE school_id = ks_school() AND classroom_id = classroom
      AND user_id = ks_user() AND role = 'teacher' AND ended_at IS NULL)
$$;
--> statement-breakpoint
CREATE FUNCTION ks_teaches_student(student text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(ks_role() = 'teacher', false) AND EXISTS (
    SELECT 1 FROM enrollment t JOIN enrollment s ON s.classroom_id = t.classroom_id
    WHERE t.school_id = ks_school() AND t.user_id = ks_user() AND t.role = 'teacher' AND t.ended_at IS NULL
      AND s.user_id = student AND s.role = 'student' AND s.ended_at IS NULL)
$$;
--> statement-breakpoint
CREATE FUNCTION ks_self(school text, student text) RETURNS boolean LANGUAGE sql STABLE AS
  $$ SELECT coalesce(school = ks_school() AND student = ks_user() AND ks_role() = 'student', false) $$;
--> statement-breakpoint
CREATE FUNCTION ks_staff_of(school text, student text) RETURNS boolean LANGUAGE sql STABLE AS
  $$ SELECT coalesce(school = ks_school() AND (ks_admin() OR ks_teaches_student(student)), false) $$;
--> statement-breakpoint
CREATE FUNCTION ks_can_see_student(school text, student text) RETURNS boolean LANGUAGE sql STABLE AS
  $$ SELECT ks_self(school, student) OR ks_staff_of(school, student) $$;
--> statement-breakpoint
CREATE FUNCTION ks_revoke_sign_in(student text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT ks_system() OR ks_school() IS NULL THEN RAISE EXCEPTION 'system context required'; END IF;
  DELETE FROM auth_session WHERE user_id = student AND (school_id = ks_school() OR school_id IS NULL);
END $$;
--> statement-breakpoint
CREATE FUNCTION ks_delete_orphan_user(student text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT ks_system() OR ks_school() IS NULL THEN RAISE EXCEPTION 'system context required'; END IF;
  DELETE FROM app_user u WHERE u.id = student
    AND u.organization_id = (SELECT organization_id FROM school WHERE id = ks_school())
    AND NOT EXISTS (SELECT 1 FROM membership m WHERE m.user_id = u.id);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION ks_revoke_sign_in(text), ks_delete_orphan_user(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION ks_revoke_sign_in(text), ks_delete_orphan_user(text) TO keystone_app;
--> statement-breakpoint

-- Grants. Not listed here (auth_session, household, child_profile, entitlement, billing_event) means no access
-- for keystone_app: sign-in and the household surface use their own connection.
GRANT USAGE ON SCHEMA public TO keystone_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON
  organization, school, classroom, app_user, membership, enrollment, external_identity, access_authorization, accommodation,
  framework_version, standard, curriculum_release, skill, skill_version, skill_standard, prerequisite_edge, misconception,
  item_family, item_version, item_answer_key,
  assignment, assignment_learner, learning_session, activity_interval, attempt, attempt_item, item_response,
  placement_snapshot, progress_evidence, mastery_projection, practice_streak, learner_presence, learning_event,
  tutor_session, tutor_message, attention_flag, safety_case, notification_delivery, outbox_event, outbox_receipt,
  export_job, export_job_subject, data_request, roster_import, roster_import_row, writing_draft
  TO keystone_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON audit_event TO keystone_app;
--> statement-breakpoint
GRANT SELECT ON rubric TO keystone_app;
--> statement-breakpoint
GRANT INSERT ON inquiry TO keystone_app;
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'organization','school','classroom','app_user','membership','enrollment','external_identity','access_authorization','accommodation',
    'framework_version','standard','curriculum_release','skill','skill_version','skill_standard','prerequisite_edge','misconception',
    'item_family','item_version','item_answer_key',
    'assignment','assignment_learner','learning_session','activity_interval','attempt','attempt_item','item_response',
    'placement_snapshot','progress_evidence','mastery_projection','practice_streak','learner_presence','learning_event',
    'tutor_session','tutor_message','attention_flag','safety_case','notification_delivery','audit_event','outbox_event','outbox_receipt',
    'export_job','export_job_subject','data_request','roster_import','roster_import_row','writing_draft'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;

  -- Curriculum: everyone reads, curriculum staff and system write. Answer keys are handled below.
  FOREACH t IN ARRAY ARRAY['framework_version','standard','curriculum_release','skill','skill_version','skill_standard',
    'prerequisite_edge','misconception','item_family','item_version'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I FOR SELECT USING (true)', t || '_read', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (ks_system() OR ks_role() = ''curriculum'') WITH CHECK (ks_system() OR ks_role() = ''curriculum'')', t || '_author', t);
  END LOOP;

  -- Learner work: the learner and their staff read; only the learner or the server writes.
  FOREACH t IN ARRAY ARRAY['learning_session','activity_interval','attempt','attempt_item','item_response','tutor_session','learner_presence'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I FOR SELECT USING (ks_can_see_student(school_id, student_id))', t || '_read', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (school_id = ks_school() AND (ks_system() OR ks_self(school_id, student_id))) WITH CHECK (school_id = ks_school() AND (ks_system() OR ks_self(school_id, student_id)))', t || '_write', t);
  END LOOP;

  -- Judgements about a learner: read by the learner and their staff, written only by the server.
  FOREACH t IN ARRAY ARRAY['placement_snapshot','progress_evidence','mastery_projection','practice_streak','learning_event'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I FOR SELECT USING (ks_can_see_student(school_id, student_id))', t || '_read', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (school_id = ks_school() AND ks_system()) WITH CHECK (school_id = ks_school() AND ks_system())', t || '_write', t);
  END LOOP;

  -- School administration only.
  FOREACH t IN ARRAY ARRAY['external_identity','access_authorization','data_request','roster_import','roster_import_row'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (school_id = ks_school() AND ks_admin()) WITH CHECK (school_id = ks_school() AND ks_admin())', t || '_admin', t);
  END LOOP;
END $$;
--> statement-breakpoint
CREATE POLICY tutor_message_read ON tutor_message FOR SELECT USING (
  CASE WHEN restricted
    THEN school_id = ks_school() AND (ks_system() OR ks_self(school_id, student_id) OR coalesce(ks_role() = 'safety', false))
    ELSE ks_can_see_student(school_id, student_id) END);
--> statement-breakpoint
CREATE POLICY tutor_message_write ON tutor_message FOR INSERT
  WITH CHECK (school_id = ks_school() AND (ks_system() OR ks_self(school_id, student_id)));
--> statement-breakpoint
CREATE POLICY tutor_message_maintain ON tutor_message FOR ALL
  USING (school_id = ks_school() AND ks_system()) WITH CHECK (school_id = ks_school() AND ks_system());
--> statement-breakpoint
CREATE POLICY item_answer_key_read ON item_answer_key FOR SELECT USING (ks_system() OR ks_role() = 'curriculum');
--> statement-breakpoint
CREATE POLICY item_answer_key_author ON item_answer_key FOR ALL
  USING (ks_system() OR ks_role() = 'curriculum') WITH CHECK (ks_system() OR ks_role() = 'curriculum');
--> statement-breakpoint
CREATE POLICY organization_read ON organization FOR SELECT
  USING (id = (SELECT organization_id FROM school WHERE school.id = ks_school()));
--> statement-breakpoint
CREATE POLICY school_read ON school FOR SELECT USING (id = ks_school());
--> statement-breakpoint
CREATE POLICY school_update ON school FOR UPDATE USING (id = ks_school() AND ks_admin()) WITH CHECK (id = ks_school() AND ks_admin());
--> statement-breakpoint
CREATE POLICY classroom_read ON classroom FOR SELECT USING (school_id = ks_school() AND (
  ks_admin() OR ks_teaches_class(id)
  OR EXISTS (SELECT 1 FROM enrollment e WHERE e.classroom_id = classroom.id AND e.user_id = ks_user() AND e.ended_at IS NULL)));
--> statement-breakpoint
CREATE POLICY classroom_write ON classroom FOR ALL
  USING (school_id = ks_school() AND ks_admin()) WITH CHECK (school_id = ks_school() AND ks_admin());
--> statement-breakpoint
CREATE POLICY membership_read ON membership FOR SELECT USING (school_id = ks_school() AND (
  ks_admin() OR ks_teaches_student(user_id) OR (user_id = ks_user() AND ks_role() IS NOT NULL)));
--> statement-breakpoint
CREATE POLICY membership_write ON membership FOR ALL
  USING (school_id = ks_school() AND ks_admin()) WITH CHECK (school_id = ks_school() AND ks_admin());
--> statement-breakpoint
CREATE POLICY app_user_read ON app_user FOR SELECT USING (
  (id = ks_user() AND ks_role() IS NOT NULL)
  OR ks_teaches_student(id)
  -- Admins and the server see everyone in the school.
  OR (ks_admin() AND EXISTS (SELECT 1 FROM membership m WHERE m.user_id = app_user.id AND m.school_id = ks_school()))
  -- Safety staff see only people named on a case (safety_case has its own policy).
  OR EXISTS (SELECT 1 FROM safety_case c WHERE c.student_id = app_user.id AND c.school_id = ks_school()));
--> statement-breakpoint
CREATE POLICY app_user_insert ON app_user FOR INSERT WITH CHECK (
  ks_admin() AND organization_id = (SELECT organization_id FROM school WHERE school.id = ks_school()));
--> statement-breakpoint
CREATE POLICY app_user_update ON app_user FOR UPDATE USING (
  ks_admin() AND EXISTS (SELECT 1 FROM membership m WHERE m.user_id = app_user.id AND m.school_id = ks_school()));
--> statement-breakpoint
CREATE POLICY enrollment_read ON enrollment FOR SELECT USING (school_id = ks_school() AND (
  ks_admin() OR ks_teaches_class(classroom_id) OR (user_id = ks_user() AND ks_role() IS NOT NULL)));
--> statement-breakpoint
CREATE POLICY enrollment_write ON enrollment FOR ALL
  USING (school_id = ks_school() AND ks_admin()) WITH CHECK (school_id = ks_school() AND ks_admin());
--> statement-breakpoint
CREATE POLICY accommodation_read ON accommodation FOR SELECT USING (ks_can_see_student(school_id, student_id));
--> statement-breakpoint
CREATE POLICY accommodation_write ON accommodation FOR ALL
  USING (school_id = ks_school() AND ks_admin()) WITH CHECK (school_id = ks_school() AND ks_admin());
--> statement-breakpoint
CREATE POLICY assignment_read ON assignment FOR SELECT USING (school_id = ks_school() AND (
  ks_admin() OR ks_teaches_class(classroom_id)
  OR EXISTS (SELECT 1 FROM assignment_learner l WHERE l.assignment_id = assignment.id AND l.student_id = ks_user())));
--> statement-breakpoint
CREATE POLICY assignment_write ON assignment FOR ALL
  USING (school_id = ks_school() AND (ks_admin() OR ks_teaches_class(classroom_id)))
  WITH CHECK (school_id = ks_school() AND (ks_admin() OR ks_teaches_class(classroom_id)));
--> statement-breakpoint
CREATE POLICY assignment_learner_read ON assignment_learner FOR SELECT USING (ks_can_see_student(school_id, student_id));
--> statement-breakpoint
CREATE POLICY assignment_learner_write ON assignment_learner FOR ALL
  USING (ks_staff_of(school_id, student_id)) WITH CHECK (ks_staff_of(school_id, student_id));
--> statement-breakpoint
CREATE POLICY attention_flag_staff ON attention_flag FOR ALL
  USING (ks_staff_of(school_id, student_id)) WITH CHECK (ks_staff_of(school_id, student_id));
--> statement-breakpoint
CREATE POLICY safety_case_read ON safety_case FOR SELECT
  USING (school_id = ks_school() AND (ks_system() OR coalesce(ks_role() = 'safety', false)));
--> statement-breakpoint
CREATE POLICY safety_case_insert ON safety_case FOR INSERT
  WITH CHECK (school_id = ks_school() AND (ks_system() OR ks_self(school_id, student_id)));
--> statement-breakpoint
CREATE POLICY safety_case_update ON safety_case FOR UPDATE
  USING (school_id = ks_school() AND (ks_system() OR coalesce(ks_role() = 'safety', false)));
--> statement-breakpoint
CREATE POLICY safety_case_delete ON safety_case FOR DELETE USING (school_id = ks_school() AND ks_system());
--> statement-breakpoint
CREATE POLICY notification_delivery_safety ON notification_delivery FOR ALL
  USING (school_id = ks_school() AND (ks_system() OR coalesce(ks_role() = 'safety', false)))
  WITH CHECK (school_id = ks_school() AND (ks_system() OR coalesce(ks_role() = 'safety', false)));
--> statement-breakpoint
CREATE POLICY audit_event_read ON audit_event FOR SELECT USING (school_id = ks_school() AND ks_admin());
--> statement-breakpoint
CREATE POLICY audit_event_insert ON audit_event FOR INSERT
  WITH CHECK (school_id = ks_school() AND (ks_system() OR ks_role() IS NOT NULL));
--> statement-breakpoint
CREATE POLICY outbox_event_system ON outbox_event FOR ALL
  USING (school_id = ks_school() AND ks_system()) WITH CHECK (school_id = ks_school() AND ks_system());
--> statement-breakpoint
CREATE POLICY outbox_event_insert ON outbox_event FOR INSERT
  WITH CHECK (school_id = ks_school() AND ks_role() IS NOT NULL);
--> statement-breakpoint
CREATE POLICY outbox_receipt_system ON outbox_receipt FOR ALL USING (ks_system()) WITH CHECK (ks_system());
--> statement-breakpoint
-- A teacher who loses the class also loses the export, including one generated earlier.
CREATE POLICY export_job_access ON export_job FOR ALL
  USING (school_id = ks_school() AND (ks_admin() OR (requested_by = ks_user() AND ks_teaches_class(classroom_id))))
  WITH CHECK (school_id = ks_school() AND (ks_admin() OR (requested_by = ks_user() AND ks_teaches_class(classroom_id))));
--> statement-breakpoint
CREATE POLICY export_job_subject_access ON export_job_subject FOR ALL
  USING (school_id = ks_school() AND EXISTS (SELECT 1 FROM export_job j WHERE j.id = export_job_id))
  WITH CHECK (school_id = ks_school() AND EXISTS (SELECT 1 FROM export_job j WHERE j.id = export_job_id));
--> statement-breakpoint
CREATE POLICY writing_draft_read ON writing_draft FOR SELECT USING (ks_can_see_student(school_id, student_id));
--> statement-breakpoint
CREATE POLICY writing_draft_write ON writing_draft FOR ALL
  USING (school_id = ks_school() AND (ks_system() OR ks_self(school_id, student_id) OR ks_teaches_student(student_id)))
  WITH CHECK (school_id = ks_school() AND (ks_system() OR ks_self(school_id, student_id) OR ks_teaches_student(student_id)));
