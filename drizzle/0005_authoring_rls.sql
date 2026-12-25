-- Hand-written: grants, row level security and guards for the authoring tables added in 0004.

GRANT SELECT, INSERT, UPDATE, DELETE ON curriculum_head, curriculum_draft, curriculum_draft_skill TO keystone_app;
--> statement-breakpoint
ALTER TABLE curriculum_head ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE curriculum_draft ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE curriculum_draft_skill ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Which release is served concerns every school, so a person's own access never moves it; the server does, after its checks.
CREATE POLICY curriculum_head_read ON curriculum_head FOR SELECT USING (true);
--> statement-breakpoint
CREATE POLICY curriculum_head_write ON curriculum_head FOR ALL USING (ks_system()) WITH CHECK (ks_system());
--> statement-breakpoint
-- Drafts hold answer keys: curriculum staff of the school that writes them, and the server.
CREATE POLICY curriculum_draft_staff ON curriculum_draft FOR ALL
  USING (school_id = ks_school() AND (ks_system() OR coalesce(ks_role() = 'curriculum', false)))
  WITH CHECK (school_id = ks_school() AND (ks_system() OR coalesce(ks_role() = 'curriculum', false)));
--> statement-breakpoint
CREATE POLICY curriculum_draft_skill_staff ON curriculum_draft_skill FOR ALL
  USING (school_id = ks_school() AND (ks_system() OR coalesce(ks_role() = 'curriculum', false)))
  WITH CHECK (school_id = ks_school() AND (ks_system() OR coalesce(ks_role() = 'curriculum', false)));
--> statement-breakpoint
-- As before, and a published release may also gain retirements. Those already recorded stay.
CREATE OR REPLACE FUNCTION ks_guard_release() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'draft' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
     AND (to_jsonb(NEW) - '{status,updated_at,published_by,retirements}'::text[]) = (to_jsonb(OLD) - '{status,updated_at,published_by,retirements}'::text[])
     AND NEW.retirements @> OLD.retirements
     AND (NEW.status = OLD.status OR (OLD.status = 'published' AND NEW.status = 'retired'))
     AND (NEW.published_by IS NULL OR NEW.published_by IS NOT DISTINCT FROM OLD.published_by) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'curriculum release % is published and immutable', OLD.id USING ERRCODE = '23000';
END $$;
--> statement-breakpoint
-- A published draft is the record of who wrote and approved what.
CREATE FUNCTION ks_guard_closed_draft() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE draft_status text;
BEGIN
  SELECT status INTO draft_status FROM curriculum_draft WHERE id = NEW.draft_id;
  -- Accounts may still be removed, which clears a name.
  IF draft_status = 'published' AND (TG_OP = 'INSERT' OR (NEW.content, NEW.status, NEW.authors, NEW.revision) IS DISTINCT FROM (OLD.content, OLD.status, OLD.authors, OLD.revision)) THEN
    RAISE EXCEPTION 'draft % is published and closed', NEW.draft_id USING ERRCODE = '23000';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER curriculum_draft_skill_closed BEFORE INSERT OR UPDATE ON curriculum_draft_skill
  FOR EACH ROW EXECUTE FUNCTION ks_guard_closed_draft();
--> statement-breakpoint
-- Databases that already hold a release go on serving the newest one.
INSERT INTO curriculum_head (id, release_id)
  SELECT 'current', id FROM curriculum_release WHERE status = 'published' ORDER BY published_at DESC, created_at DESC LIMIT 1;
