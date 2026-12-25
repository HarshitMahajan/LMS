CREATE TABLE "curriculum_draft_skill" (
	"id" text PRIMARY KEY NOT NULL,
	"seq" bigint GENERATED ALWAYS AS IDENTITY (sequence name "curriculum_draft_skill_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"school_id" text NOT NULL,
	"draft_id" text NOT NULL,
	"skill_key" text NOT NULL,
	"revision" integer NOT NULL,
	"content" jsonb NOT NULL,
	"status" text NOT NULL,
	"authors" jsonb NOT NULL,
	"submitted_by" text,
	"submitted_at" timestamp with time zone,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"comment" text,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "curriculum_draft_skill_uq" UNIQUE("draft_id","skill_key"),
	CONSTRAINT "curriculum_draft_skill_status_valid" CHECK ("curriculum_draft_skill"."status" in ('editing', 'submitted', 'approved', 'returned')),
	CONSTRAINT "curriculum_draft_skill_independent" CHECK ("curriculum_draft_skill"."status" <> 'approved' or "curriculum_draft_skill"."reviewed_by" is null or not jsonb_exists("curriculum_draft_skill"."authors", "curriculum_draft_skill"."reviewed_by"))
);
--> statement-breakpoint
CREATE TABLE "curriculum_draft" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"seq" bigint GENERATED ALWAYS AS IDENTITY (sequence name "curriculum_draft_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"school_id" text NOT NULL,
	"title" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"base_release_id" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_by" text,
	"published_release_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "curriculum_draft_school_id_uq" UNIQUE("school_id","id"),
	CONSTRAINT "curriculum_draft_status_valid" CHECK ("curriculum_draft"."status" in ('open', 'published', 'discarded')),
	CONSTRAINT "curriculum_draft_published" CHECK (("curriculum_draft"."status" = 'published') = ("curriculum_draft"."published_release_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "curriculum_head" (
	"id" text PRIMARY KEY NOT NULL,
	"release_id" text NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "curriculum_head_single" CHECK ("curriculum_head"."id" = 'current')
);
--> statement-breakpoint
ALTER TABLE "curriculum_release" ADD COLUMN "base_release_id" text;--> statement-breakpoint
ALTER TABLE "curriculum_release" ADD COLUMN "note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "curriculum_release" ADD COLUMN "retirements" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "skill_version" ADD COLUMN "short_name" text;--> statement-breakpoint
ALTER TABLE "curriculum_draft_skill" ADD CONSTRAINT "curriculum_draft_skill_skill_key_skill_key_fk" FOREIGN KEY ("skill_key") REFERENCES "public"."skill"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_draft_skill" ADD CONSTRAINT "curriculum_draft_skill_submitted_by_app_user_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_draft_skill" ADD CONSTRAINT "curriculum_draft_skill_reviewed_by_app_user_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_draft_skill" ADD CONSTRAINT "curriculum_draft_skill_updated_by_app_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_draft_skill" ADD CONSTRAINT "curriculum_draft_skill_draft_fk" FOREIGN KEY ("school_id","draft_id") REFERENCES "public"."curriculum_draft"("school_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_draft" ADD CONSTRAINT "curriculum_draft_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_draft" ADD CONSTRAINT "curriculum_draft_base_release_id_curriculum_release_id_fk" FOREIGN KEY ("base_release_id") REFERENCES "public"."curriculum_release"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_draft" ADD CONSTRAINT "curriculum_draft_created_by_app_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_draft" ADD CONSTRAINT "curriculum_draft_published_release_id_curriculum_release_id_fk" FOREIGN KEY ("published_release_id") REFERENCES "public"."curriculum_release"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_head" ADD CONSTRAINT "curriculum_head_release_id_curriculum_release_id_fk" FOREIGN KEY ("release_id") REFERENCES "public"."curriculum_release"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "curriculum_draft_one_open_uq" ON "curriculum_draft" USING btree ("school_id") WHERE "curriculum_draft"."status" = 'open';--> statement-breakpoint
ALTER TABLE "curriculum_release" ADD CONSTRAINT "curriculum_release_base_release_id_curriculum_release_id_fk" FOREIGN KEY ("base_release_id") REFERENCES "public"."curriculum_release"("id") ON DELETE no action ON UPDATE no action;