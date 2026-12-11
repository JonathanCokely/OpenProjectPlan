CREATE TABLE "embed_stats" (
	"project_id" text NOT NULL,
	"day" date NOT NULL,
	"host" text DEFAULT '' NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	"clicks" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "embed_stats_project_id_day_host_pk" PRIMARY KEY("project_id","day","host")
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "embed_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "embed_domains" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "embed_stats" ADD CONSTRAINT "embed_stats_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;