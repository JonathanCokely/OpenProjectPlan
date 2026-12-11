CREATE TYPE "public"."agent_access" AS ENUM('contribute', 'read', 'none');--> statement-breakpoint
CREATE TYPE "public"."contact_status" AS ENUM('new', 'contacted', 'archived');--> statement-breakpoint
CREATE TYPE "public"."org_role" AS ENUM('owner', 'admin', 'member');--> statement-breakpoint
CREATE TYPE "public"."term_kind" AS ENUM('category', 'stage', 'neighborhood', 'detail');--> statement-breakpoint
CREATE TYPE "public"."term_status" AS ENUM('approved', 'pending', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."translation_status" AS ENUM('pending', 'ready', 'failed');--> statement-breakpoint
CREATE TABLE "audit_events" (
	"id" text PRIMARY KEY NOT NULL,
	"action" text NOT NULL,
	"actor_id" text,
	"actor_name" text DEFAULT '' NOT NULL,
	"via" text DEFAULT 'web' NOT NULL,
	"agent_client" text,
	"organization_id" text,
	"project_id" text,
	"project_title" text,
	"target_type" text,
	"target_id" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content_translations" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"locale" text NOT NULL,
	"source_locale" text NOT NULL,
	"items" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" "translation_status" DEFAULT 'pending' NOT NULL,
	"model" text,
	"error" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invitations" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text,
	"project_id" text,
	"role" text NOT NULL,
	"token_hash" text NOT NULL,
	"email" text,
	"note" text DEFAULT '' NOT NULL,
	"created_by_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_by_id" text,
	"accepted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitations_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "invitations_one_target" CHECK (("invitations"."organization_id" is null) <> ("invitations"."project_id" is null))
);
--> statement-breakpoint
CREATE TABLE "organization_members" (
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" "org_role" DEFAULT 'member' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_members_organization_id_user_id_pk" PRIMARY KEY("organization_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'other' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"website" text,
	"contact_email" text,
	"neighborhood" text,
	"default_visibility" "project_visibility" DEFAULT 'public' NOT NULL,
	"default_agent_access" "agent_access" DEFAULT 'contribute' NOT NULL,
	"members_can_create_projects" boolean DEFAULT true NOT NULL,
	"created_by_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizations_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "project_contacts" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"user_id" text,
	"name" text NOT NULL,
	"email" text,
	"phone" text,
	"message" text DEFAULT '' NOT NULL,
	"interests" text[] DEFAULT '{}'::text[] NOT NULL,
	"preferred_language" text,
	"neighborhood" text,
	"status" "contact_status" DEFAULT 'new' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"source_hash" text,
	"handled_by_id" text,
	"handled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "taxonomy_terms" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" "term_kind" NOT NULL,
	"key" text NOT NULL,
	"label" text NOT NULL,
	"labels" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"organization_id" text,
	"status" "term_status" DEFAULT 'pending' NOT NULL,
	"tone" text,
	"icon" text,
	"field_type" text,
	"options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"position" integer DEFAULT 100 NOT NULL,
	"built_in" boolean DEFAULT false NOT NULL,
	"created_by_id" text,
	"reviewed_by_id" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "taxonomy_terms_scope_key" UNIQUE NULLS NOT DISTINCT("kind","organization_id","key")
);
--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "stage" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "stage" SET DATA TYPE text USING "stage"::text;--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "stage" SET DEFAULT 'idea';--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "category" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "category" SET DATA TYPE text USING "category"::text;--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "category" SET DEFAULT 'other';--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "organization_id" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "language" text DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "auto_translate" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "agent_access" "agent_access" DEFAULT 'contribute' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "contact_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "contact_prompt" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "details" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "locale" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "bio" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "neighborhood" text;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_translations" ADD CONSTRAINT "content_translations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_accepted_by_id_user_id_fk" FOREIGN KEY ("accepted_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_contacts" ADD CONSTRAINT "project_contacts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_contacts" ADD CONSTRAINT "project_contacts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_contacts" ADD CONSTRAINT "project_contacts_handled_by_id_user_id_fk" FOREIGN KEY ("handled_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "taxonomy_terms" ADD CONSTRAINT "taxonomy_terms_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "taxonomy_terms" ADD CONSTRAINT "taxonomy_terms_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "taxonomy_terms" ADD CONSTRAINT "taxonomy_terms_reviewed_by_id_user_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_events_project_idx" ON "audit_events" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_events_organization_idx" ON "audit_events" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_events_actor_idx" ON "audit_events" USING btree ("actor_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_events_created_idx" ON "audit_events" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "content_translations_project_locale_idx" ON "content_translations" USING btree ("project_id","locale");--> statement-breakpoint
CREATE INDEX "content_translations_status_idx" ON "content_translations" USING btree ("status","requested_at");--> statement-breakpoint
CREATE INDEX "invitations_organization_idx" ON "invitations" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "invitations_project_idx" ON "invitations" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "organization_members_user_idx" ON "organization_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "project_contacts_project_idx" ON "project_contacts" USING btree ("project_id","status","created_at");--> statement-breakpoint
CREATE INDEX "project_contacts_source_idx" ON "project_contacts" USING btree ("source_hash","created_at");--> statement-breakpoint
CREATE INDEX "project_contacts_user_idx" ON "project_contacts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "taxonomy_terms_kind_idx" ON "taxonomy_terms" USING btree ("kind","status","position");--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "projects_organization_idx" ON "projects" USING btree ("organization_id");--> statement-breakpoint
DROP TYPE "public"."project_category";--> statement-breakpoint
DROP TYPE "public"."project_stage";--> statement-breakpoint
-- The built-in categories, stages, and neighborhoods (formerly enums and site config).
INSERT INTO "taxonomy_terms" ("id", "kind", "key", "label", "labels", "status", "tone", "icon", "position", "built_in") VALUES
('term_category_public_space', 'category', 'public_space', 'Public space', '{"es": "Espacio público"}'::jsonb, 'approved', NULL, 'trees', 10, true),
('term_category_infrastructure', 'category', 'infrastructure', 'Infrastructure', '{"es": "Infraestructura"}'::jsonb, 'approved', NULL, 'construction', 20, true),
('term_category_small_business', 'category', 'small_business', 'Small business', '{"es": "Pequeña empresa"}'::jsonb, 'approved', NULL, 'store', 30, true),
('term_category_housing', 'category', 'housing', 'Housing', '{"es": "Vivienda"}'::jsonb, 'approved', NULL, 'home', 40, true),
('term_category_arts_culture', 'category', 'arts_culture', 'Arts & culture', '{"es": "Arte y cultura"}'::jsonb, 'approved', NULL, 'palette', 50, true),
('term_category_food', 'category', 'food', 'Food', '{"es": "Alimentos"}'::jsonb, 'approved', NULL, 'utensils', 60, true),
('term_category_transportation', 'category', 'transportation', 'Transportation', '{"es": "Transporte"}'::jsonb, 'approved', NULL, 'bus', 70, true),
('term_category_environment', 'category', 'environment', 'Environment', '{"es": "Medio ambiente"}'::jsonb, 'approved', NULL, 'leaf', 80, true),
('term_category_other', 'category', 'other', 'Other', '{"es": "Otro"}'::jsonb, 'approved', NULL, 'shapes', 1000, true),
('term_stage_idea', 'stage', 'idea', 'Idea', '{"es": "Idea"}'::jsonb, 'approved', 'neutral', NULL, 10, true),
('term_stage_planning', 'stage', 'planning', 'Planning', '{"es": "Planificación"}'::jsonb, 'approved', 'info', NULL, 20, true),
('term_stage_seeking_support', 'stage', 'seeking_support', 'Seeking support', '{"es": "Buscando apoyo"}'::jsonb, 'approved', 'support', NULL, 30, true),
('term_stage_in_progress', 'stage', 'in_progress', 'In progress', '{"es": "En marcha"}'::jsonb, 'approved', 'work', NULL, 40, true),
('term_stage_completed', 'stage', 'completed', 'Completed', '{"es": "Terminado"}'::jsonb, 'approved', 'done', NULL, 50, true),
('term_stage_paused', 'stage', 'paused', 'Paused', '{"es": "En pausa"}'::jsonb, 'approved', 'muted', NULL, 60, true),
('term_neighborhood_pendleton-heights', 'neighborhood', 'pendleton-heights', 'Pendleton Heights', '{}'::jsonb, 'approved', NULL, NULL, 10, true),
('term_neighborhood_scarritt-renaissance', 'neighborhood', 'scarritt-renaissance', 'Scarritt Renaissance', '{}'::jsonb, 'approved', NULL, NULL, 20, true),
('term_neighborhood_indian-mound', 'neighborhood', 'indian-mound', 'Indian Mound', '{}'::jsonb, 'approved', NULL, NULL, 30, true),
('term_neighborhood_lykins', 'neighborhood', 'lykins', 'Lykins', '{}'::jsonb, 'approved', NULL, NULL, 40, true),
('term_neighborhood_sheffield', 'neighborhood', 'sheffield', 'Sheffield', '{}'::jsonb, 'approved', NULL, NULL, 50, true),
('term_neighborhood_independence-plaza', 'neighborhood', 'independence-plaza', 'Independence Plaza', '{}'::jsonb, 'approved', NULL, NULL, 60, true)
ON CONFLICT DO NOTHING;--> statement-breakpoint
-- Neighborhoods projects already use that aren't on the list wait for a site admin.
INSERT INTO "taxonomy_terms" ("id", "kind", "key", "label", "status", "position")
SELECT gen_random_uuid()::text, 'neighborhood', trim(both '-' from lower(regexp_replace(n.name, '[^a-zA-Z0-9]+', '-', 'g'))), n.name, 'pending', 500
FROM (SELECT DISTINCT ON (lower(trim("neighborhood"))) trim("neighborhood") AS name FROM "projects" WHERE "neighborhood" IS NOT NULL AND trim("neighborhood") <> '') n
WHERE lower(n.name) NOT IN (SELECT lower("label") FROM "taxonomy_terms" WHERE "kind" = 'neighborhood')
  AND trim(both '-' from lower(regexp_replace(n.name, '[^a-zA-Z0-9]+', '-', 'g'))) <> ''
ON CONFLICT DO NOTHING;
