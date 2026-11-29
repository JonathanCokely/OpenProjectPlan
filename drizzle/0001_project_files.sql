CREATE TYPE "public"."file_access" AS ENUM('public', 'members');--> statement-breakpoint
CREATE TYPE "public"."file_category" AS ENUM('rendering', 'photo', 'site_plan', 'budget', 'permit', 'support_letter', 'study', 'meeting_notes', 'funding_application', 'other');--> statement-breakpoint
CREATE TYPE "public"."file_status" AS ENUM('uploading', 'pending', 'active');--> statement-breakpoint
CREATE TABLE "project_files" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"uploader_id" text NOT NULL,
	"origin" "content_origin" DEFAULT 'human' NOT NULL,
	"agent_client" text,
	"status" "file_status" DEFAULT 'uploading' NOT NULL,
	"access" "file_access" DEFAULT 'public' NOT NULL,
	"category" "file_category" DEFAULT 'other' NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"filename" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"sha256" text,
	"storage_key" text NOT NULL,
	"thumbnail_key" text,
	"preview_key" text,
	"width" integer,
	"height" integer,
	"page_count" integer,
	"extracted_text" text,
	"reviewed_by_id" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "project_files" ADD CONSTRAINT "project_files_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_files" ADD CONSTRAINT "project_files_uploader_id_user_id_fk" FOREIGN KEY ("uploader_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_files" ADD CONSTRAINT "project_files_reviewed_by_id_user_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_files_project_idx" ON "project_files" USING btree ("project_id","status","created_at");--> statement-breakpoint
CREATE INDEX "project_files_uploader_idx" ON "project_files" USING btree ("uploader_id","created_at");