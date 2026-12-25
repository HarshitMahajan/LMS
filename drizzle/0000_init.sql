CREATE TABLE "curriculum_release" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"title" text NOT NULL,
	"framework_version_id" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"published_by" text,
	"validation" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "curriculum_release_status_valid" CHECK ("curriculum_release"."status" in ('draft', 'published', 'retired')),
	CONSTRAINT "curriculum_release_published_at" CHECK ("curriculum_release"."status" = 'draft' or "curriculum_release"."published_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "framework_version" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"jurisdiction" text NOT NULL,
	"version" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "framework_version_uq" UNIQUE("code","jurisdiction","version")
);
--> statement-breakpoint
CREATE TABLE "item_answer_key" (
	"item_version_id" text PRIMARY KEY NOT NULL,
	"answer" text NOT NULL,
	"explanation" text NOT NULL,
	"misconceptions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"hints" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"alternate_example" text
);
--> statement-breakpoint
CREATE TABLE "item_family" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"skill_key" text NOT NULL,
	"description" text
);
--> statement-breakpoint
CREATE TABLE "item_version" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"release_id" text NOT NULL,
	"skill_version_id" text NOT NULL,
	"item_key" text NOT NULL,
	"family_id" text NOT NULL,
	"pool" text NOT NULL,
	"form" text,
	"band" integer NOT NULL,
	"sequence" integer DEFAULT 0 NOT NULL,
	"response_type" text NOT NULL,
	"prompt" text NOT NULL,
	"choices" jsonb,
	"accessibility" jsonb,
	"provenance" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "item_version_release_key_uq" UNIQUE("release_id","item_key"),
	CONSTRAINT "item_version_release_id_uq" UNIQUE("release_id","id"),
	CONSTRAINT "item_version_pool_valid" CHECK ("item_version"."pool" in ('practice', 'check', 'retention', 'placement', 'public')),
	CONSTRAINT "item_version_form_valid" CHECK ("item_version"."form" in ('A', 'B', 'C')),
	CONSTRAINT "item_version_response_type_valid" CHECK ("item_version"."response_type" in ('multiple_choice', 'whole_number', 'fraction')),
	CONSTRAINT "item_version_status_valid" CHECK ("item_version"."status" in ('draft', 'approved', 'retired')),
	CONSTRAINT "item_version_band_range" CHECK ("item_version"."band" between 1 and 4),
	CONSTRAINT "item_version_form_only_checks" CHECK (("item_version"."pool" = 'check') = ("item_version"."form" is not null)),
	CONSTRAINT "item_version_choices_match_type" CHECK (("item_version"."response_type" = 'multiple_choice') = ("item_version"."choices" is not null))
);
--> statement-breakpoint
CREATE TABLE "misconception" (
	"release_id" text NOT NULL,
	"code" text NOT NULL,
	"label" text NOT NULL,
	CONSTRAINT "misconception_release_id_code_pk" PRIMARY KEY("release_id","code")
);
--> statement-breakpoint
CREATE TABLE "prerequisite_edge" (
	"release_id" text NOT NULL,
	"skill_version_id" text NOT NULL,
	"prerequisite_skill_version_id" text NOT NULL,
	"kind" text DEFAULT 'hard' NOT NULL,
	CONSTRAINT "prerequisite_edge_pk" PRIMARY KEY("skill_version_id","prerequisite_skill_version_id"),
	CONSTRAINT "prerequisite_edge_no_self" CHECK ("prerequisite_edge"."skill_version_id" <> "prerequisite_edge"."prerequisite_skill_version_id"),
	CONSTRAINT "prerequisite_edge_kind_valid" CHECK ("prerequisite_edge"."kind" in ('hard', 'recommended'))
);
--> statement-breakpoint
CREATE TABLE "skill_standard" (
	"skill_version_id" text NOT NULL,
	"standard_id" text NOT NULL,
	CONSTRAINT "skill_standard_skill_version_id_standard_id_pk" PRIMARY KEY("skill_version_id","standard_id")
);
--> statement-breakpoint
CREATE TABLE "skill_version" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"release_id" text NOT NULL,
	"skill_key" text NOT NULL,
	"position" integer NOT NULL,
	"strand" text NOT NULL,
	"title" text NOT NULL,
	"objective" text NOT NULL,
	"grade" integer NOT NULL,
	"lesson" jsonb NOT NULL,
	"mini_lesson" text,
	CONSTRAINT "skill_version_release_key_uq" UNIQUE("release_id","skill_key"),
	CONSTRAINT "skill_version_release_id_uq" UNIQUE("release_id","id"),
	CONSTRAINT "skill_version_strand_valid" CHECK ("skill_version"."strand" in ('fractions', 'ratios', 'proportions'))
);
--> statement-breakpoint
CREATE TABLE "skill" (
	"key" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "standard" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"framework_version_id" text NOT NULL,
	"code" text NOT NULL,
	"description" text,
	"grade" integer,
	CONSTRAINT "standard_code_uq" UNIQUE("framework_version_id","code")
);
--> statement-breakpoint
CREATE TABLE "access_authorization" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"subject_user_id" text,
	"kind" text NOT NULL,
	"granted_by_name" text NOT NULL,
	"document_ref" text,
	"scope" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "access_authorization_kind_valid" CHECK ("access_authorization"."kind" in ('school_agreement', 'guardian_consent', 'staff_access', 'support_access'))
);
--> statement-breakpoint
CREATE TABLE "accommodation" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"student_id" text NOT NULL,
	"code" text NOT NULL,
	"label" text NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"applies_to_assessment" boolean DEFAULT true NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "classroom" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"name" text NOT NULL,
	"grade" integer NOT NULL,
	"period" text NOT NULL,
	"roster_version" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "classroom_school_id_uq" UNIQUE("school_id","id"),
	CONSTRAINT "classroom_grade_range" CHECK ("classroom"."grade" between 0 and 12)
);
--> statement-breakpoint
CREATE TABLE "enrollment" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"classroom_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "enrollment_role_valid" CHECK ("enrollment"."role" in ('student', 'teacher')),
	CONSTRAINT "enrollment_dates_ordered" CHECK ("enrollment"."ended_at" >= "enrollment"."started_at")
);
--> statement-breakpoint
CREATE TABLE "external_identity" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"user_id" text NOT NULL,
	"provider" text DEFAULT 'csv' NOT NULL,
	"external_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "external_identity_external_uq" UNIQUE("school_id","provider","external_id"),
	CONSTRAINT "external_identity_user_uq" UNIQUE("school_id","provider","user_id")
);
--> statement-breakpoint
CREATE TABLE "membership" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "membership_school_user_uq" UNIQUE("school_id","user_id"),
	CONSTRAINT "membership_role_valid" CHECK ("membership"."role" in ('student', 'teacher', 'school_admin', 'curriculum', 'safety')),
	CONSTRAINT "membership_status_valid" CHECK ("membership"."status" in ('active', 'inactive'))
);
--> statement-breakpoint
CREATE TABLE "organization" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "school" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"time_zone" text DEFAULT 'America/New_York' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_user" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"organization_id" text,
	"name" text NOT NULL,
	"email" text,
	"grade" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_user_grade_range" CHECK ("app_user"."grade" between 0 and 12)
);
--> statement-breakpoint
CREATE TABLE "activity_interval" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"student_id" text NOT NULL,
	"classroom_id" text,
	"session_id" text,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone NOT NULL,
	CONSTRAINT "activity_interval_ordered" CHECK ("activity_interval"."ended_at" >= "activity_interval"."started_at")
);
--> statement-breakpoint
CREATE TABLE "assignment_learner" (
	"school_id" text NOT NULL,
	"assignment_id" text NOT NULL,
	"student_id" text NOT NULL,
	"status" text DEFAULT 'assigned' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assignment_learner_assignment_id_student_id_pk" PRIMARY KEY("assignment_id","student_id"),
	CONSTRAINT "assignment_learner_scope_uq" UNIQUE("school_id","assignment_id","student_id"),
	CONSTRAINT "assignment_learner_status_valid" CHECK ("assignment_learner"."status" in ('assigned', 'in_progress', 'completed', 'withdrawn'))
);
--> statement-breakpoint
CREATE TABLE "assignment" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"classroom_id" text NOT NULL,
	"type" text NOT NULL,
	"release_id" text NOT NULL,
	"skill_key" text,
	"due_date" date,
	"override_reason" text,
	"created_by" text,
	"idempotency_key" text NOT NULL,
	"payload_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assignment_school_id_uq" UNIQUE("school_id","id"),
	CONSTRAINT "assignment_idempotency_uq" UNIQUE("created_by","idempotency_key"),
	CONSTRAINT "assignment_type_valid" CHECK ("assignment"."type" in ('placement', 'skill')),
	CONSTRAINT "assignment_skill_required" CHECK ("assignment"."type" <> 'skill' or "assignment"."skill_key" is not null)
);
--> statement-breakpoint
CREATE TABLE "attempt_item" (
	"school_id" text NOT NULL,
	"student_id" text NOT NULL,
	"attempt_id" text NOT NULL,
	"release_id" text NOT NULL,
	"item_version_id" text NOT NULL,
	"sequence" integer NOT NULL,
	CONSTRAINT "attempt_item_attempt_id_item_version_id_pk" PRIMARY KEY("attempt_id","item_version_id"),
	CONSTRAINT "attempt_item_sequence_uq" UNIQUE("attempt_id","sequence")
);
--> statement-breakpoint
CREATE TABLE "attempt" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"student_id" text NOT NULL,
	"session_id" text NOT NULL,
	"release_id" text NOT NULL,
	"skill_version_id" text,
	"kind" text NOT NULL,
	"form" text,
	"policy_version" text NOT NULL,
	"policy" jsonb NOT NULL,
	"accommodations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'in_progress' NOT NULL,
	"score" integer,
	"total" integer,
	"outcome" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"submitted_at" timestamp with time zone,
	CONSTRAINT "attempt_scope_uq" UNIQUE("id","school_id","student_id","release_id"),
	CONSTRAINT "attempt_owner_uq" UNIQUE("id","school_id","student_id"),
	CONSTRAINT "attempt_kind_valid" CHECK ("attempt"."kind" in ('placement', 'practice', 'check', 'retention')),
	CONSTRAINT "attempt_status_valid" CHECK ("attempt"."status" in ('in_progress', 'submitted', 'abandoned')),
	CONSTRAINT "attempt_outcome_valid" CHECK ("attempt"."outcome" in ('validated', 'continue_practice', 'needs_support', 'retained', 'review_due', 'placed')),
	CONSTRAINT "attempt_submitted_at" CHECK (("attempt"."status" = 'submitted') = ("attempt"."submitted_at" is not null)),
	CONSTRAINT "attempt_score_range" CHECK ("attempt"."score" between 0 and "attempt"."total")
);
--> statement-breakpoint
CREATE TABLE "item_response" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"student_id" text NOT NULL,
	"attempt_id" text NOT NULL,
	"item_version_id" text NOT NULL,
	"request_id" text NOT NULL,
	"sequence" integer NOT NULL,
	"answer" text NOT NULL,
	"unsure" boolean DEFAULT false NOT NULL,
	"correct" boolean,
	"misconception_code" text,
	"feedback" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "item_response_request_uq" UNIQUE("attempt_id","request_id"),
	CONSTRAINT "item_response_sequence_uq" UNIQUE("attempt_id","sequence"),
	CONSTRAINT "item_response_sequence_positive" CHECK ("item_response"."sequence" >= 1),
	CONSTRAINT "item_response_answer_length" CHECK (char_length("item_response"."answer") <= 40)
);
--> statement-breakpoint
CREATE TABLE "learner_presence" (
	"school_id" text NOT NULL,
	"student_id" text NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL,
	"last_activity_at" timestamp with time zone NOT NULL,
	CONSTRAINT "learner_presence_school_id_student_id_pk" PRIMARY KEY("school_id","student_id")
);
--> statement-breakpoint
CREATE TABLE "learning_event" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"student_id" text NOT NULL,
	"classroom_id" text NOT NULL,
	"type" text NOT NULL,
	"label" text NOT NULL,
	"detail" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_session" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"student_id" text NOT NULL,
	"assignment_id" text,
	"classroom_id" text NOT NULL,
	"kind" text NOT NULL,
	"release_id" text NOT NULL,
	"skill_version_id" text,
	"goal_skill_key" text,
	"phase" text NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"queued_prerequisite" boolean DEFAULT false NOT NULL,
	"item_tries" integer DEFAULT 0 NOT NULL,
	"hints_served" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"observations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"next_session_id" text,
	"path_reason" text,
	"last_activity_at" timestamp with time zone,
	"last_heartbeat_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_session_scope_uq" UNIQUE("id","school_id","student_id"),
	CONSTRAINT "learning_session_release_uq" UNIQUE("id","release_id"),
	CONSTRAINT "learning_session_kind_valid" CHECK ("learning_session"."kind" in ('placement', 'skill', 'retention')),
	CONSTRAINT "learning_session_assignment_required" CHECK ("learning_session"."kind" = 'retention' or "learning_session"."assignment_id" is not null),
	CONSTRAINT "learning_session_phase_valid" CHECK ("learning_session"."phase" in ('placement', 'instruction', 'practice', 'check', 'result', 'corrective', 'retention', 'complete')),
	CONSTRAINT "learning_session_counters" CHECK ("learning_session"."revision" >= 0 and "learning_session"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "mastery_projection" (
	"school_id" text NOT NULL,
	"student_id" text NOT NULL,
	"skill_key" text NOT NULL,
	"status" text DEFAULT 'not_started' NOT NULL,
	"validated_at" timestamp with time zone,
	"retention_due_at" timestamp with time zone,
	"retention_closes_at" timestamp with time zone,
	"retained_at" timestamp with time zone,
	"last_score" integer,
	"last_total" integer,
	"failed_check_count" integer DEFAULT 0 NOT NULL,
	"last_evidence_id" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mastery_projection_school_id_student_id_skill_key_pk" PRIMARY KEY("school_id","student_id","skill_key"),
	CONSTRAINT "mastery_projection_status_valid" CHECK ("mastery_projection"."status" in ('not_started', 'in_progress', 'validated', 'retained', 'review_due')),
	CONSTRAINT "mastery_projection_validated_at" CHECK ("mastery_projection"."status" not in ('validated', 'retained', 'review_due') or "mastery_projection"."validated_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "placement_snapshot" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"student_id" text NOT NULL,
	"attempt_id" text NOT NULL,
	"release_id" text NOT NULL,
	"strand" text NOT NULL,
	"band" integer,
	"confidence" text NOT NULL,
	"observations" integer NOT NULL,
	"policy_version" text NOT NULL,
	"override_band" integer,
	"override_reason" text,
	"override_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "placement_snapshot_strand_uq" UNIQUE("attempt_id","strand"),
	CONSTRAINT "placement_snapshot_strand_valid" CHECK ("placement_snapshot"."strand" in ('fractions', 'ratios', 'proportions')),
	CONSTRAINT "placement_snapshot_confidence_valid" CHECK ("placement_snapshot"."confidence" in ('high', 'medium', 'low', 'unknown')),
	CONSTRAINT "placement_snapshot_band_range" CHECK ("placement_snapshot"."band" between 1 and 4 and "placement_snapshot"."override_band" between 1 and 4),
	CONSTRAINT "placement_snapshot_override_reason" CHECK ("placement_snapshot"."override_band" is null or "placement_snapshot"."override_reason" is not null)
);
--> statement-breakpoint
CREATE TABLE "practice_streak" (
	"school_id" text NOT NULL,
	"student_id" text NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"request_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "practice_streak_school_id_student_id_pk" PRIMARY KEY("school_id","student_id"),
	CONSTRAINT "practice_streak_count" CHECK ("practice_streak"."count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "progress_evidence" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"student_id" text NOT NULL,
	"skill_key" text NOT NULL,
	"release_id" text NOT NULL,
	"attempt_id" text,
	"kind" text NOT NULL,
	"score" integer,
	"total" integer,
	"policy_version" text NOT NULL,
	"detail" text,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "progress_evidence_kind_valid" CHECK ("progress_evidence"."kind" in ('check_passed', 'check_failed', 'retention_passed', 'retention_failed', 'practice', 'placement_probe', 'override')),
	CONSTRAINT "progress_evidence_score_range" CHECK ("progress_evidence"."score" between 0 and "progress_evidence"."total")
);
--> statement-breakpoint
CREATE TABLE "attention_flag" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"classroom_id" text NOT NULL,
	"student_id" text NOT NULL,
	"assignment_id" text,
	"type" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"skill_key" text,
	"title" text NOT NULL,
	"reason" text NOT NULL,
	"note" text,
	"evidence" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_signal_at" timestamp with time zone DEFAULT now() NOT NULL,
	"acknowledged_at" timestamp with time zone,
	"acknowledged_by" text,
	"resolved_at" timestamp with time zone,
	"resolved_by" text,
	"resolution_reason" text,
	CONSTRAINT "attention_flag_type_valid" CHECK ("attention_flag"."type" in ('struggle', 'idle', 'offline', 'repeated_check_failure', 'placement_review', 'bank_exhausted')),
	CONSTRAINT "attention_flag_status_valid" CHECK ("attention_flag"."status" in ('open', 'acknowledged', 'resolved')),
	CONSTRAINT "attention_flag_resolved_at" CHECK (("attention_flag"."status" = 'resolved') = ("attention_flag"."resolved_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "audit_event" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"actor_id" text NOT NULL,
	"actor_role" text NOT NULL,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_event_actor_role_valid" CHECK ("audit_event"."actor_role" in ('student', 'teacher', 'school_admin', 'curriculum', 'safety', 'system'))
);
--> statement-breakpoint
CREATE TABLE "data_request" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"type" text NOT NULL,
	"status" text DEFAULT 'received' NOT NULL,
	"student_id" text NOT NULL,
	"student_name" text,
	"requested_by" text NOT NULL,
	"verified_by" text,
	"retention_exceptions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"receipt" text,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "data_request_type_valid" CHECK ("data_request"."type" in ('access', 'correction', 'deletion')),
	CONSTRAINT "data_request_status_valid" CHECK ("data_request"."status" in ('received', 'verified', 'completed', 'rejected')),
	CONSTRAINT "data_request_completion" CHECK ("data_request"."status" <> 'completed' or ("data_request"."completed_at" is not null and "data_request"."receipt" is not null))
);
--> statement-breakpoint
CREATE TABLE "export_job_subject" (
	"school_id" text NOT NULL,
	"export_job_id" text NOT NULL,
	"student_id" text NOT NULL,
	CONSTRAINT "export_job_subject_export_job_id_student_id_pk" PRIMARY KEY("export_job_id","student_id")
);
--> statement-breakpoint
CREATE TABLE "export_job" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"classroom_id" text,
	"requested_by" text,
	"kind" text NOT NULL,
	"scope" jsonb NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"object_key" text,
	"expires_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "export_job_school_id_uq" UNIQUE("school_id","id"),
	CONSTRAINT "export_job_kind_valid" CHECK ("export_job"."kind" in ('class_report_csv', 'learner_summary', 'data_access_package')),
	CONSTRAINT "export_job_status_valid" CHECK ("export_job"."status" in ('queued', 'running', 'complete', 'failed', 'revoked', 'expired'))
);
--> statement-breakpoint
CREATE TABLE "notification_delivery" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"safety_case_id" text,
	"recipient_user_id" text,
	"channel" text NOT NULL,
	"template" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"dedupe_key" text NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"acknowledged_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_delivery_dedupe_uq" UNIQUE("dedupe_key"),
	CONSTRAINT "notification_delivery_status_valid" CHECK ("notification_delivery"."status" in ('queued', 'sent', 'delivered', 'failed')),
	CONSTRAINT "notification_delivery_channel_valid" CHECK ("notification_delivery"."channel" in ('email', 'sms', 'in_app'))
);
--> statement-breakpoint
CREATE TABLE "outbox_event" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"type" text NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"actor_id" text,
	"subject_id" text,
	"session_id" text,
	"revision" integer,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	"attempt_count" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outbox_receipt" (
	"consumer" text NOT NULL,
	"event_id" text NOT NULL,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outbox_receipt_consumer_event_id_pk" PRIMARY KEY("consumer","event_id")
);
--> statement-breakpoint
CREATE TABLE "roster_import_row" (
	"school_id" text NOT NULL,
	"import_id" text NOT NULL,
	"line" integer NOT NULL,
	"external_id" text NOT NULL,
	"name" text NOT NULL,
	"grade" text NOT NULL,
	"roster_status" text NOT NULL,
	"action" text NOT NULL,
	"message" text,
	"student_id" text,
	CONSTRAINT "roster_import_row_import_id_line_pk" PRIMARY KEY("import_id","line"),
	CONSTRAINT "roster_import_row_action_valid" CHECK ("roster_import_row"."action" in ('create', 'update', 'unchanged', 'deactivate', 'error'))
);
--> statement-breakpoint
CREATE TABLE "roster_import" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"classroom_id" text NOT NULL,
	"uploaded_by" text,
	"status" text DEFAULT 'previewed' NOT NULL,
	"source_hash" text NOT NULL,
	"roster_version" integer NOT NULL,
	"result" jsonb,
	"committed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roster_import_school_id_uq" UNIQUE("school_id","id"),
	CONSTRAINT "roster_import_status_valid" CHECK ("roster_import"."status" in ('previewed', 'committed', 'failed', 'expired')),
	CONSTRAINT "roster_import_committed" CHECK (("roster_import"."status" = 'committed') = ("roster_import"."committed_at" is not null and "roster_import"."result" is not null))
);
--> statement-breakpoint
CREATE TABLE "safety_case" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"student_id" text NOT NULL,
	"tutor_message_id" text,
	"category" text NOT NULL,
	"excerpt" text NOT NULL,
	"classifier_version" text,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"delivered_at" timestamp with time zone,
	"acknowledged_at" timestamp with time zone,
	"acknowledged_by" text,
	"disposition" text,
	"retention_hold_until" timestamp with time zone,
	"retention_hold_reason" text,
	CONSTRAINT "safety_case_category_valid" CHECK ("safety_case"."category" in ('self_harm', 'abuse', 'violence', 'other')),
	CONSTRAINT "safety_case_ack_needs_disposition" CHECK (("safety_case"."acknowledged_at" is null) = ("safety_case"."disposition" is null)),
	CONSTRAINT "safety_case_hold_needs_reason" CHECK ("safety_case"."retention_hold_until" is null or "safety_case"."retention_hold_reason" is not null)
);
--> statement-breakpoint
CREATE TABLE "tutor_message" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"student_id" text NOT NULL,
	"tutor_session_id" text NOT NULL,
	"request_id" text NOT NULL,
	"role" text NOT NULL,
	"source" text,
	"text" text NOT NULL,
	"item_version_id" text,
	"hint_step" integer,
	"restricted" boolean DEFAULT false NOT NULL,
	"meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tutor_message_request_uq" UNIQUE("tutor_session_id","request_id","role"),
	CONSTRAINT "tutor_message_role_valid" CHECK ("tutor_message"."role" in ('student', 'tutor')),
	CONSTRAINT "tutor_message_source_valid" CHECK ("tutor_message"."source" in ('authored', 'model', 'safety')),
	CONSTRAINT "tutor_message_length" CHECK (char_length("tutor_message"."text") <= 2000)
);
--> statement-breakpoint
CREATE TABLE "tutor_session" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"student_id" text NOT NULL,
	"session_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tutor_session_session_uq" UNIQUE("session_id"),
	CONSTRAINT "tutor_session_scope_uq" UNIQUE("id","school_id","student_id")
);
--> statement-breakpoint
CREATE TABLE "auth_session" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"user_id" text NOT NULL,
	"school_id" text,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "auth_session_token_uq" UNIQUE("token_hash"),
	CONSTRAINT "auth_session_expiry_after_creation" CHECK ("auth_session"."expires_at" > "auth_session"."created_at")
);
--> statement-breakpoint
CREATE TABLE "inquiry" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"reference" text NOT NULL,
	"name" text NOT NULL,
	"work_email" text NOT NULL,
	"role" text NOT NULL,
	"school" text NOT NULL,
	"state" text NOT NULL,
	"grades" text NOT NULL,
	"students" integer NOT NULL,
	"needs" text,
	"crm_reference" text,
	"handed_off_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inquiry_reference_uq" UNIQUE("reference"),
	CONSTRAINT "inquiry_role_valid" CHECK ("inquiry"."role" in ('principal', 'intervention_director', 'math_lead', 'teacher', 'district_it', 'other')),
	CONSTRAINT "inquiry_students_range" CHECK ("inquiry"."students" between 1 and 100000)
);
--> statement-breakpoint
CREATE TABLE "billing_event" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"provider" text NOT NULL,
	"provider_event_id" text NOT NULL,
	"household_id" text,
	"type" text NOT NULL,
	"payload" jsonb NOT NULL,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_event_provider_uq" UNIQUE("provider","provider_event_id")
);
--> statement-breakpoint
CREATE TABLE "child_profile" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"household_id" text NOT NULL,
	"display_name" text NOT NULL,
	"grade" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "child_profile_household_uq" UNIQUE("household_id","id"),
	CONSTRAINT "child_profile_grade_range" CHECK ("child_profile"."grade" between 0 and 12)
);
--> statement-breakpoint
CREATE TABLE "entitlement" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"household_id" text NOT NULL,
	"child_profile_id" text NOT NULL,
	"subject" text NOT NULL,
	"kind" text NOT NULL,
	"status" text NOT NULL,
	"provider_subscription_ref" text,
	"current_period_end" timestamp with time zone,
	"cancel_at_period_end" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "entitlement_subject_valid" CHECK ("entitlement"."subject" in ('math', 'ela')),
	CONSTRAINT "entitlement_kind_valid" CHECK ("entitlement"."kind" in ('free_diagnostic', 'monthly', 'annual')),
	CONSTRAINT "entitlement_status_valid" CHECK ("entitlement"."status" in ('active', 'past_due', 'canceled', 'refunded', 'consumed', 'expired'))
);
--> statement-breakpoint
CREATE TABLE "household" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"owner_user_id" text NOT NULL,
	"billing_customer_ref" text,
	"authorized_at" timestamp with time zone,
	"notice_version" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "household_owner_uq" UNIQUE("owner_user_id")
);
--> statement-breakpoint
CREATE TABLE "rubric" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"key" text NOT NULL,
	"version" integer NOT NULL,
	"title" text NOT NULL,
	"criteria" jsonb NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rubric_version_uq" UNIQUE("key","version")
);
--> statement-breakpoint
CREATE TABLE "writing_draft" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text,
	"student_id" text,
	"child_profile_id" text,
	"prompt_key" text NOT NULL,
	"rubric_id" text,
	"outline" text,
	"body" text DEFAULT '' NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"feedback" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"accommodations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"released_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "writing_draft_status_valid" CHECK ("writing_draft"."status" in ('draft', 'submitted', 'returned', 'released')),
	CONSTRAINT "writing_draft_one_owner" CHECK (("writing_draft"."school_id" is null) = ("writing_draft"."student_id" is null) and num_nonnulls("writing_draft"."student_id", "writing_draft"."child_profile_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "curriculum_release" ADD CONSTRAINT "curriculum_release_framework_version_id_framework_version_id_fk" FOREIGN KEY ("framework_version_id") REFERENCES "public"."framework_version"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_release" ADD CONSTRAINT "curriculum_release_published_by_app_user_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_answer_key" ADD CONSTRAINT "item_answer_key_item_version_id_item_version_id_fk" FOREIGN KEY ("item_version_id") REFERENCES "public"."item_version"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_family" ADD CONSTRAINT "item_family_skill_key_skill_key_fk" FOREIGN KEY ("skill_key") REFERENCES "public"."skill"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_version" ADD CONSTRAINT "item_version_family_id_item_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."item_family"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_version" ADD CONSTRAINT "item_version_skill_fk" FOREIGN KEY ("release_id","skill_version_id") REFERENCES "public"."skill_version"("release_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "misconception" ADD CONSTRAINT "misconception_release_id_curriculum_release_id_fk" FOREIGN KEY ("release_id") REFERENCES "public"."curriculum_release"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prerequisite_edge" ADD CONSTRAINT "prerequisite_edge_skill_fk" FOREIGN KEY ("release_id","skill_version_id") REFERENCES "public"."skill_version"("release_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prerequisite_edge" ADD CONSTRAINT "prerequisite_edge_prereq_fk" FOREIGN KEY ("release_id","prerequisite_skill_version_id") REFERENCES "public"."skill_version"("release_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_standard" ADD CONSTRAINT "skill_standard_skill_version_id_skill_version_id_fk" FOREIGN KEY ("skill_version_id") REFERENCES "public"."skill_version"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_standard" ADD CONSTRAINT "skill_standard_standard_id_standard_id_fk" FOREIGN KEY ("standard_id") REFERENCES "public"."standard"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_version" ADD CONSTRAINT "skill_version_release_id_curriculum_release_id_fk" FOREIGN KEY ("release_id") REFERENCES "public"."curriculum_release"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_version" ADD CONSTRAINT "skill_version_skill_key_skill_key_fk" FOREIGN KEY ("skill_key") REFERENCES "public"."skill"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "standard" ADD CONSTRAINT "standard_framework_version_id_framework_version_id_fk" FOREIGN KEY ("framework_version_id") REFERENCES "public"."framework_version"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_authorization" ADD CONSTRAINT "access_authorization_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_authorization" ADD CONSTRAINT "access_authorization_subject_user_id_app_user_id_fk" FOREIGN KEY ("subject_user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accommodation" ADD CONSTRAINT "accommodation_created_by_app_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accommodation" ADD CONSTRAINT "accommodation_member_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."membership"("school_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classroom" ADD CONSTRAINT "classroom_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrollment" ADD CONSTRAINT "enrollment_classroom_fk" FOREIGN KEY ("school_id","classroom_id") REFERENCES "public"."classroom"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrollment" ADD CONSTRAINT "enrollment_member_fk" FOREIGN KEY ("school_id","user_id") REFERENCES "public"."membership"("school_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_identity" ADD CONSTRAINT "external_identity_member_fk" FOREIGN KEY ("school_id","user_id") REFERENCES "public"."membership"("school_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school" ADD CONSTRAINT "school_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_user" ADD CONSTRAINT "app_user_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_interval" ADD CONSTRAINT "activity_interval_member_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."membership"("school_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_interval" ADD CONSTRAINT "activity_interval_classroom_fk" FOREIGN KEY ("school_id","classroom_id") REFERENCES "public"."classroom"("school_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_interval" ADD CONSTRAINT "activity_interval_session_fk" FOREIGN KEY ("session_id","school_id","student_id") REFERENCES "public"."learning_session"("id","school_id","student_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_learner" ADD CONSTRAINT "assignment_learner_assignment_fk" FOREIGN KEY ("school_id","assignment_id") REFERENCES "public"."assignment"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_learner" ADD CONSTRAINT "assignment_learner_member_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."membership"("school_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment" ADD CONSTRAINT "assignment_release_id_curriculum_release_id_fk" FOREIGN KEY ("release_id") REFERENCES "public"."curriculum_release"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment" ADD CONSTRAINT "assignment_skill_key_skill_key_fk" FOREIGN KEY ("skill_key") REFERENCES "public"."skill"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment" ADD CONSTRAINT "assignment_created_by_app_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment" ADD CONSTRAINT "assignment_classroom_fk" FOREIGN KEY ("school_id","classroom_id") REFERENCES "public"."classroom"("school_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attempt_item" ADD CONSTRAINT "attempt_item_attempt_fk" FOREIGN KEY ("attempt_id","school_id","student_id","release_id") REFERENCES "public"."attempt"("id","school_id","student_id","release_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attempt_item" ADD CONSTRAINT "attempt_item_item_fk" FOREIGN KEY ("release_id","item_version_id") REFERENCES "public"."item_version"("release_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attempt" ADD CONSTRAINT "attempt_session_fk" FOREIGN KEY ("session_id","school_id","student_id") REFERENCES "public"."learning_session"("id","school_id","student_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attempt" ADD CONSTRAINT "attempt_session_release_fk" FOREIGN KEY ("session_id","release_id") REFERENCES "public"."learning_session"("id","release_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attempt" ADD CONSTRAINT "attempt_skill_fk" FOREIGN KEY ("release_id","skill_version_id") REFERENCES "public"."skill_version"("release_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_response" ADD CONSTRAINT "item_response_attempt_item_fk" FOREIGN KEY ("attempt_id","item_version_id") REFERENCES "public"."attempt_item"("attempt_id","item_version_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_response" ADD CONSTRAINT "item_response_scope_fk" FOREIGN KEY ("attempt_id","school_id","student_id") REFERENCES "public"."attempt"("id","school_id","student_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_presence" ADD CONSTRAINT "learner_presence_member_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."membership"("school_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_event" ADD CONSTRAINT "learning_event_member_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."membership"("school_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_event" ADD CONSTRAINT "learning_event_classroom_fk" FOREIGN KEY ("school_id","classroom_id") REFERENCES "public"."classroom"("school_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_session" ADD CONSTRAINT "learning_session_release_id_curriculum_release_id_fk" FOREIGN KEY ("release_id") REFERENCES "public"."curriculum_release"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_session" ADD CONSTRAINT "learning_session_goal_skill_key_skill_key_fk" FOREIGN KEY ("goal_skill_key") REFERENCES "public"."skill"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_session" ADD CONSTRAINT "learning_session_learner_fk" FOREIGN KEY ("school_id","assignment_id","student_id") REFERENCES "public"."assignment_learner"("school_id","assignment_id","student_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_session" ADD CONSTRAINT "learning_session_member_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."membership"("school_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_session" ADD CONSTRAINT "learning_session_classroom_fk" FOREIGN KEY ("school_id","classroom_id") REFERENCES "public"."classroom"("school_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_session" ADD CONSTRAINT "learning_session_skill_fk" FOREIGN KEY ("release_id","skill_version_id") REFERENCES "public"."skill_version"("release_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mastery_projection" ADD CONSTRAINT "mastery_projection_skill_key_skill_key_fk" FOREIGN KEY ("skill_key") REFERENCES "public"."skill"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mastery_projection" ADD CONSTRAINT "mastery_projection_last_evidence_id_progress_evidence_id_fk" FOREIGN KEY ("last_evidence_id") REFERENCES "public"."progress_evidence"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mastery_projection" ADD CONSTRAINT "mastery_projection_member_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."membership"("school_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placement_snapshot" ADD CONSTRAINT "placement_snapshot_override_by_app_user_id_fk" FOREIGN KEY ("override_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placement_snapshot" ADD CONSTRAINT "placement_snapshot_attempt_fk" FOREIGN KEY ("attempt_id","school_id","student_id","release_id") REFERENCES "public"."attempt"("id","school_id","student_id","release_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_streak" ADD CONSTRAINT "practice_streak_member_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."membership"("school_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress_evidence" ADD CONSTRAINT "progress_evidence_skill_key_skill_key_fk" FOREIGN KEY ("skill_key") REFERENCES "public"."skill"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress_evidence" ADD CONSTRAINT "progress_evidence_release_id_curriculum_release_id_fk" FOREIGN KEY ("release_id") REFERENCES "public"."curriculum_release"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress_evidence" ADD CONSTRAINT "progress_evidence_member_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."membership"("school_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress_evidence" ADD CONSTRAINT "progress_evidence_attempt_fk" FOREIGN KEY ("attempt_id","school_id","student_id","release_id") REFERENCES "public"."attempt"("id","school_id","student_id","release_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attention_flag" ADD CONSTRAINT "attention_flag_skill_key_skill_key_fk" FOREIGN KEY ("skill_key") REFERENCES "public"."skill"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attention_flag" ADD CONSTRAINT "attention_flag_acknowledged_by_app_user_id_fk" FOREIGN KEY ("acknowledged_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attention_flag" ADD CONSTRAINT "attention_flag_resolved_by_app_user_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attention_flag" ADD CONSTRAINT "attention_flag_learner_fk" FOREIGN KEY ("school_id","assignment_id","student_id") REFERENCES "public"."assignment_learner"("school_id","assignment_id","student_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attention_flag" ADD CONSTRAINT "attention_flag_member_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."membership"("school_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attention_flag" ADD CONSTRAINT "attention_flag_classroom_fk" FOREIGN KEY ("school_id","classroom_id") REFERENCES "public"."classroom"("school_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_request" ADD CONSTRAINT "data_request_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_request" ADD CONSTRAINT "data_request_verified_by_app_user_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_job_subject" ADD CONSTRAINT "export_job_subject_job_fk" FOREIGN KEY ("school_id","export_job_id") REFERENCES "public"."export_job"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_job_subject" ADD CONSTRAINT "export_job_subject_member_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."membership"("school_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_job" ADD CONSTRAINT "export_job_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_job" ADD CONSTRAINT "export_job_requested_by_app_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_job" ADD CONSTRAINT "export_job_classroom_fk" FOREIGN KEY ("school_id","classroom_id") REFERENCES "public"."classroom"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_delivery" ADD CONSTRAINT "notification_delivery_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_delivery" ADD CONSTRAINT "notification_delivery_safety_case_id_safety_case_id_fk" FOREIGN KEY ("safety_case_id") REFERENCES "public"."safety_case"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_delivery" ADD CONSTRAINT "notification_delivery_recipient_user_id_app_user_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox_event" ADD CONSTRAINT "outbox_event_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox_receipt" ADD CONSTRAINT "outbox_receipt_event_id_outbox_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."outbox_event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roster_import_row" ADD CONSTRAINT "roster_import_row_student_id_app_user_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roster_import_row" ADD CONSTRAINT "roster_import_row_import_fk" FOREIGN KEY ("school_id","import_id") REFERENCES "public"."roster_import"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roster_import" ADD CONSTRAINT "roster_import_uploaded_by_app_user_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roster_import" ADD CONSTRAINT "roster_import_classroom_fk" FOREIGN KEY ("school_id","classroom_id") REFERENCES "public"."classroom"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "safety_case" ADD CONSTRAINT "safety_case_tutor_message_id_tutor_message_id_fk" FOREIGN KEY ("tutor_message_id") REFERENCES "public"."tutor_message"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "safety_case" ADD CONSTRAINT "safety_case_acknowledged_by_app_user_id_fk" FOREIGN KEY ("acknowledged_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "safety_case" ADD CONSTRAINT "safety_case_member_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."membership"("school_id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_message" ADD CONSTRAINT "tutor_message_item_version_id_item_version_id_fk" FOREIGN KEY ("item_version_id") REFERENCES "public"."item_version"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_message" ADD CONSTRAINT "tutor_message_session_fk" FOREIGN KEY ("tutor_session_id","school_id","student_id") REFERENCES "public"."tutor_session"("id","school_id","student_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_session" ADD CONSTRAINT "tutor_session_session_fk" FOREIGN KEY ("session_id","school_id","student_id") REFERENCES "public"."learning_session"("id","school_id","student_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_session" ADD CONSTRAINT "auth_session_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_session" ADD CONSTRAINT "auth_session_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_event" ADD CONSTRAINT "billing_event_household_id_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."household"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "child_profile" ADD CONSTRAINT "child_profile_household_id_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."household"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlement" ADD CONSTRAINT "entitlement_child_fk" FOREIGN KEY ("household_id","child_profile_id") REFERENCES "public"."child_profile"("household_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household" ADD CONSTRAINT "household_owner_user_id_app_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "writing_draft" ADD CONSTRAINT "writing_draft_child_profile_id_child_profile_id_fk" FOREIGN KEY ("child_profile_id") REFERENCES "public"."child_profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "writing_draft" ADD CONSTRAINT "writing_draft_rubric_id_rubric_id_fk" FOREIGN KEY ("rubric_id") REFERENCES "public"."rubric"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "writing_draft" ADD CONSTRAINT "writing_draft_released_by_app_user_id_fk" FOREIGN KEY ("released_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "writing_draft" ADD CONSTRAINT "writing_draft_member_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."membership"("school_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "item_family_skill_idx" ON "item_family" USING btree ("skill_key");--> statement-breakpoint
CREATE INDEX "item_version_pool_idx" ON "item_version" USING btree ("skill_version_id","pool","form","band");--> statement-breakpoint
CREATE INDEX "item_version_family_idx" ON "item_version" USING btree ("family_id");--> statement-breakpoint
CREATE INDEX "prerequisite_edge_prereq_idx" ON "prerequisite_edge" USING btree ("prerequisite_skill_version_id");--> statement-breakpoint
CREATE INDEX "prerequisite_edge_release_idx" ON "prerequisite_edge" USING btree ("release_id");--> statement-breakpoint
CREATE INDEX "skill_standard_standard_idx" ON "skill_standard" USING btree ("standard_id");--> statement-breakpoint
CREATE INDEX "skill_version_key_idx" ON "skill_version" USING btree ("skill_key");--> statement-breakpoint
CREATE INDEX "access_authorization_school_idx" ON "access_authorization" USING btree ("school_id","subject_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "accommodation_active_uq" ON "accommodation" USING btree ("school_id","student_id","code") WHERE "accommodation"."ended_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "enrollment_active_uq" ON "enrollment" USING btree ("classroom_id","user_id") WHERE "enrollment"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "enrollment_user_idx" ON "enrollment" USING btree ("school_id","user_id");--> statement-breakpoint
CREATE INDEX "enrollment_classroom_idx" ON "enrollment" USING btree ("classroom_id","role");--> statement-breakpoint
CREATE INDEX "membership_user_idx" ON "membership" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "membership_school_role_idx" ON "membership" USING btree ("school_id","role","status");--> statement-breakpoint
CREATE INDEX "school_organization_idx" ON "school" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "app_user_email_uq" ON "app_user" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "app_user_organization_idx" ON "app_user" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "activity_interval_student_idx" ON "activity_interval" USING btree ("school_id","student_id","started_at");--> statement-breakpoint
CREATE INDEX "activity_interval_session_idx" ON "activity_interval" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "assignment_learner_student_idx" ON "assignment_learner" USING btree ("school_id","student_id","status");--> statement-breakpoint
CREATE INDEX "assignment_classroom_idx" ON "assignment" USING btree ("classroom_id","created_at");--> statement-breakpoint
CREATE INDEX "attempt_item_student_idx" ON "attempt_item" USING btree ("school_id","student_id");--> statement-breakpoint
CREATE INDEX "attempt_item_item_idx" ON "attempt_item" USING btree ("item_version_id");--> statement-breakpoint
CREATE UNIQUE INDEX "attempt_in_progress_uq" ON "attempt" USING btree ("session_id") WHERE "attempt"."status" = 'in_progress';--> statement-breakpoint
CREATE INDEX "attempt_student_idx" ON "attempt" USING btree ("school_id","student_id","started_at");--> statement-breakpoint
CREATE INDEX "attempt_session_idx" ON "attempt" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "item_response_student_idx" ON "item_response" USING btree ("school_id","student_id","created_at");--> statement-breakpoint
CREATE INDEX "learning_event_student_idx" ON "learning_event" USING btree ("school_id","student_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_session_open_uq" ON "learning_session" USING btree ("assignment_id","student_id") WHERE "learning_session"."completed_at" is null and "learning_session"."assignment_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "learning_session_open_retention_uq" ON "learning_session" USING btree ("student_id","skill_version_id") WHERE "learning_session"."completed_at" is null and "learning_session"."kind" = 'retention';--> statement-breakpoint
CREATE INDEX "learning_session_student_idx" ON "learning_session" USING btree ("school_id","student_id","updated_at");--> statement-breakpoint
CREATE INDEX "mastery_projection_skill_idx" ON "mastery_projection" USING btree ("school_id","skill_key","status");--> statement-breakpoint
CREATE INDEX "mastery_projection_retention_idx" ON "mastery_projection" USING btree ("retention_due_at") WHERE "mastery_projection"."status" = 'validated';--> statement-breakpoint
CREATE INDEX "placement_snapshot_student_idx" ON "placement_snapshot" USING btree ("school_id","student_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "progress_evidence_attempt_uq" ON "progress_evidence" USING btree ("attempt_id","skill_key") WHERE "progress_evidence"."attempt_id" is not null;--> statement-breakpoint
CREATE INDEX "progress_evidence_student_idx" ON "progress_evidence" USING btree ("school_id","student_id","occurred_at");--> statement-breakpoint
CREATE INDEX "progress_evidence_school_time_idx" ON "progress_evidence" USING btree ("school_id","occurred_at","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "attention_flag_one_open_uq" ON "attention_flag" USING btree ("student_id",coalesce("assignment_id", ''),"type") WHERE "attention_flag"."status" <> 'resolved';--> statement-breakpoint
CREATE INDEX "attention_flag_class_idx" ON "attention_flag" USING btree ("classroom_id","status","opened_at");--> statement-breakpoint
CREATE INDEX "attention_flag_student_idx" ON "attention_flag" USING btree ("school_id","student_id");--> statement-breakpoint
CREATE INDEX "audit_event_school_at_idx" ON "audit_event" USING btree ("school_id","at");--> statement-breakpoint
CREATE INDEX "audit_event_target_idx" ON "audit_event" USING btree ("target_type","target_id");--> statement-breakpoint
CREATE INDEX "data_request_school_idx" ON "data_request" USING btree ("school_id","status","created_at");--> statement-breakpoint
CREATE INDEX "export_job_subject_student_idx" ON "export_job_subject" USING btree ("school_id","student_id");--> statement-breakpoint
CREATE INDEX "export_job_requester_idx" ON "export_job" USING btree ("school_id","requested_by","created_at");--> statement-breakpoint
CREATE INDEX "export_job_expiry_idx" ON "export_job" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "notification_delivery_due_idx" ON "notification_delivery" USING btree ("next_attempt_at") WHERE "notification_delivery"."status" in ('queued', 'failed');--> statement-breakpoint
CREATE INDEX "notification_delivery_case_idx" ON "notification_delivery" USING btree ("safety_case_id");--> statement-breakpoint
CREATE INDEX "outbox_event_pending_idx" ON "outbox_event" USING btree ("available_at","occurred_at") WHERE "outbox_event"."published_at" is null;--> statement-breakpoint
CREATE INDEX "outbox_event_school_idx" ON "outbox_event" USING btree ("school_id","occurred_at");--> statement-breakpoint
CREATE INDEX "outbox_event_subject_idx" ON "outbox_event" USING btree ("subject_id");--> statement-breakpoint
CREATE INDEX "roster_import_row_external_idx" ON "roster_import_row" USING btree ("school_id","external_id");--> statement-breakpoint
CREATE INDEX "roster_import_classroom_idx" ON "roster_import" USING btree ("classroom_id","created_at");--> statement-breakpoint
CREATE INDEX "safety_case_queue_idx" ON "safety_case" USING btree ("school_id","acknowledged_at","opened_at");--> statement-breakpoint
CREATE INDEX "safety_case_student_idx" ON "safety_case" USING btree ("school_id","student_id");--> statement-breakpoint
CREATE INDEX "tutor_message_session_idx" ON "tutor_message" USING btree ("tutor_session_id","created_at");--> statement-breakpoint
CREATE INDEX "tutor_message_student_idx" ON "tutor_message" USING btree ("school_id","student_id");--> statement-breakpoint
CREATE INDEX "tutor_session_student_idx" ON "tutor_session" USING btree ("school_id","student_id");--> statement-breakpoint
CREATE INDEX "auth_session_user_idx" ON "auth_session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "auth_session_expiry_idx" ON "auth_session" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "inquiry_pending_idx" ON "inquiry" USING btree ("created_at") WHERE "inquiry"."handed_off_at" is null;--> statement-breakpoint
CREATE INDEX "billing_event_household_idx" ON "billing_event" USING btree ("household_id");--> statement-breakpoint
CREATE UNIQUE INDEX "entitlement_one_free_uq" ON "entitlement" USING btree ("child_profile_id","subject") WHERE "entitlement"."kind" = 'free_diagnostic';--> statement-breakpoint
CREATE INDEX "entitlement_household_idx" ON "entitlement" USING btree ("household_id","status");--> statement-breakpoint
CREATE INDEX "writing_draft_student_idx" ON "writing_draft" USING btree ("school_id","student_id");--> statement-breakpoint
CREATE INDEX "writing_draft_child_idx" ON "writing_draft" USING btree ("child_profile_id");