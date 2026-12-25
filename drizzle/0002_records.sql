CREATE TABLE "learner_placement" (
	"school_id" text NOT NULL,
	"student_id" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"observations" jsonb NOT NULL,
	"estimates" jsonb NOT NULL,
	"seq" bigint GENERATED ALWAYS AS IDENTITY (sequence name "learner_placement_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	CONSTRAINT "learner_placement_school_id_student_id_pk" PRIMARY KEY("school_id","student_id")
);
--> statement-breakpoint
CREATE TABLE "learner_revision" (
	"school_id" text NOT NULL,
	"student_id" text NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "learner_revision_school_id_student_id_pk" PRIMARY KEY("school_id","student_id")
);
--> statement-breakpoint
CREATE TABLE "idempotency_key" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"payload_hash" text NOT NULL,
	"assignment_id" text NOT NULL,
	"assigned" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"seq" bigint GENERATED ALWAYS AS IDENTITY (sequence name "idempotency_key_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1)
);
--> statement-breakpoint
CREATE TABLE "safety_contact" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"school_id" text NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"priority" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"seq" bigint GENERATED ALWAYS AS IDENTITY (sequence name "safety_contact_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1)
);
--> statement-breakpoint
CREATE TABLE "account_token" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"user_id" text NOT NULL,
	"purpose" text NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"seq" bigint GENERATED ALWAYS AS IDENTITY (sequence name "account_token_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	CONSTRAINT "account_token_purpose_valid" CHECK ("account_token"."purpose" in ('invite', 'reset'))
);
--> statement-breakpoint
CREATE TABLE "credential" (
	"user_id" text PRIMARY KEY NOT NULL,
	"secret_hash" text NOT NULL,
	"must_change" boolean DEFAULT false NOT NULL,
	"failed_attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"seq" bigint GENERATED ALWAYS AS IDENTITY (sequence name "credential_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	CONSTRAINT "credential_failed_attempts" CHECK ("credential"."failed_attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "system_setting" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "worker_state" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"last_tick_at" timestamp with time zone NOT NULL,
	"seq" bigint GENERATED ALWAYS AS IDENTITY (sequence name "worker_state_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1)
);
--> statement-breakpoint
ALTER TABLE "skill_version" DROP CONSTRAINT "skill_version_strand_valid";--> statement-breakpoint
ALTER TABLE "learning_session" DROP CONSTRAINT "learning_session_assignment_required";--> statement-breakpoint
ALTER TABLE "placement_snapshot" DROP CONSTRAINT "placement_snapshot_strand_valid";--> statement-breakpoint
ALTER TABLE "notification_delivery" DROP CONSTRAINT "notification_delivery_status_valid";--> statement-breakpoint
ALTER TABLE "item_response" ALTER COLUMN "attempt_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "item_response" ALTER COLUMN "item_version_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "item_response" ALTER COLUMN "request_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "item_response" ALTER COLUMN "sequence" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "tutor_message" ALTER COLUMN "tutor_session_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "tutor_message" ALTER COLUMN "request_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "access_authorization" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "access_authorization_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "accommodation" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "classroom" ADD COLUMN "join_code" text;--> statement-breakpoint
ALTER TABLE "classroom" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "classroom_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "enrollment" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "enrollment" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "enrollment_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "membership" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "membership_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "school" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "school_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "activity_interval" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "activity_interval_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "assignment" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "assignment_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "item_response" ADD COLUMN "classroom_id" text;--> statement-breakpoint
ALTER TABLE "item_response" ADD COLUMN "session_id" text;--> statement-breakpoint
ALTER TABLE "item_response" ADD COLUMN "skill_key" text;--> statement-breakpoint
ALTER TABLE "item_response" ADD COLUMN "item_key" text;--> statement-breakpoint
ALTER TABLE "item_response" ADD COLUMN "family_key" text;--> statement-breakpoint
ALTER TABLE "item_response" ADD COLUMN "phase" text;--> statement-breakpoint
ALTER TABLE "item_response" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "item_response_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "learner_presence" ADD COLUMN "pings" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "learner_presence" ADD COLUMN "simulated" text;--> statement-breakpoint
ALTER TABLE "learner_presence" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "learner_presence_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "learning_event" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "learning_event_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "learning_session" ADD COLUMN "skill_key" text;--> statement-breakpoint
ALTER TABLE "learning_session" ADD COLUMN "item_keys" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "learning_session" ADD COLUMN "form" text;--> statement-breakpoint
ALTER TABLE "learning_session" ADD COLUMN "practice_total" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "learning_session" ADD COLUMN "total" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "learning_session" ADD COLUMN "answers" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "learning_session" ADD COLUMN "unsure" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "learning_session" ADD COLUMN "requests" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "learning_session" ADD COLUMN "result" jsonb;--> statement-breakpoint
ALTER TABLE "learning_session" ADD COLUMN "policy_version" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "learning_session" ADD COLUMN "accommodations" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "learning_session" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "learning_session_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "mastery_projection" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "mastery_projection_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "practice_streak" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "practice_streak_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "attention_flag" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "attention_flag_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "audit_event" ADD COLUMN "summary" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "audit_event" ADD COLUMN "target_user_id" text;--> statement-breakpoint
ALTER TABLE "audit_event" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "audit_event_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "data_request" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "data_request_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "notification_delivery" ADD COLUMN "contact_id" text;--> statement-breakpoint
ALTER TABLE "notification_delivery" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "notification_delivery_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "outbox_event" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "outbox_event_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "roster_import" ADD COLUMN "csv" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "roster_import" ADD COLUMN "preview" jsonb;--> statement-breakpoint
ALTER TABLE "roster_import" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "roster_import_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "safety_case" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "safety_case_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "tutor_message" ADD COLUMN "session_id" text;--> statement-breakpoint
ALTER TABLE "tutor_message" ADD COLUMN "item_key" text;--> statement-breakpoint
ALTER TABLE "tutor_message" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "tutor_message_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "auth_session" ADD COLUMN "method" text DEFAULT 'demo' NOT NULL;--> statement-breakpoint
ALTER TABLE "auth_session" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "auth_session_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "inquiry" ADD COLUMN "extra" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "inquiry" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "inquiry_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "learner_placement" ADD CONSTRAINT "learner_placement_member_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."membership"("school_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_revision" ADD CONSTRAINT "learner_revision_member_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."membership"("school_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idempotency_key" ADD CONSTRAINT "idempotency_key_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "safety_contact" ADD CONSTRAINT "safety_contact_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_token" ADD CONSTRAINT "account_token_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_token" ADD CONSTRAINT "account_token_created_by_app_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credential" ADD CONSTRAINT "credential_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idempotency_key_school_idx" ON "idempotency_key" USING btree ("school_id");--> statement-breakpoint
CREATE INDEX "safety_contact_school_idx" ON "safety_contact" USING btree ("school_id","active","priority");--> statement-breakpoint
CREATE INDEX "account_token_user_idx" ON "account_token" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "account_token_expiry_idx" ON "account_token" USING btree ("expires_at");--> statement-breakpoint
ALTER TABLE "item_response" ADD CONSTRAINT "item_response_skill_key_skill_key_fk" FOREIGN KEY ("skill_key") REFERENCES "public"."skill"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_response" ADD CONSTRAINT "item_response_member_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."membership"("school_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_response" ADD CONSTRAINT "item_response_classroom_fk" FOREIGN KEY ("school_id","classroom_id") REFERENCES "public"."classroom"("school_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_session" ADD CONSTRAINT "learning_session_skill_key_skill_key_fk" FOREIGN KEY ("skill_key") REFERENCES "public"."skill"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_delivery" ADD CONSTRAINT "notification_delivery_contact_id_safety_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."safety_contact"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_message" ADD CONSTRAINT "tutor_message_session_id_learning_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."learning_session"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_message" ADD CONSTRAINT "tutor_message_member_fk" FOREIGN KEY ("school_id","student_id") REFERENCES "public"."membership"("school_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "item_response_session_idx" ON "item_response" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "audit_event_actor_idx" ON "audit_event" USING btree ("school_id","actor_id","action");--> statement-breakpoint
ALTER TABLE "classroom" ADD CONSTRAINT "classroom_join_code_uq" UNIQUE("join_code");--> statement-breakpoint
ALTER TABLE "tutor_message" ADD CONSTRAINT "tutor_message_replay_uq" UNIQUE("session_id","request_id","role");--> statement-breakpoint
ALTER TABLE "item_response" ADD CONSTRAINT "item_response_phase_valid" CHECK ("item_response"."phase" in ('placement', 'instruction', 'practice', 'check', 'result', 'corrective', 'retention', 'complete'));--> statement-breakpoint
ALTER TABLE "item_response" ADD CONSTRAINT "item_response_source" CHECK (num_nonnulls("item_response"."session_id", "item_response"."attempt_id") >= 1);--> statement-breakpoint
ALTER TABLE "learner_presence" ADD CONSTRAINT "learner_presence_simulated_valid" CHECK ("learner_presence"."simulated" in ('working', 'idle', 'offline'));--> statement-breakpoint
ALTER TABLE "learning_session" ADD CONSTRAINT "learning_session_skill_matches" CHECK ("learning_session"."skill_version_id" is null or "learning_session"."skill_key" is null or "learning_session"."skill_version_id" = "learning_session"."release_id" || ':' || "learning_session"."skill_key");--> statement-breakpoint
ALTER TABLE "notification_delivery" ADD CONSTRAINT "notification_delivery_status_valid" CHECK ("notification_delivery"."status" in ('queued', 'sent', 'delivered', 'failed', 'abandoned'));--> statement-breakpoint
ALTER TABLE "tutor_message" ADD CONSTRAINT "tutor_message_owner" CHECK (num_nonnulls("tutor_message"."session_id", "tutor_message"."tutor_session_id") >= 1);--> statement-breakpoint
ALTER TABLE "auth_session" ADD CONSTRAINT "auth_session_method_valid" CHECK ("auth_session"."method" in ('demo', 'password', 'student_pin', 'google'));