CREATE TABLE "crew_jobs" (
	"id" serial PRIMARY KEY NOT NULL,
	"video_id" integer,
	"chapter_id" integer,
	"series_id" integer,
	"role" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempt" integer DEFAULT 1 NOT NULL,
	"model" text,
	"started_at" timestamp,
	"finished_at" timestamp,
	"summary" text,
	"output" jsonb,
	"score" double precision,
	"run_url" text
);
--> statement-breakpoint
CREATE TABLE "crew_lessons" (
	"id" serial PRIMARY KEY NOT NULL,
	"role" text NOT NULL,
	"channel" text NOT NULL,
	"rule" text NOT NULL,
	"evidence" jsonb NOT NULL,
	"status" text DEFAULT 'trial' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"trial_video_ids" integer[] DEFAULT '{}' NOT NULL,
	"metric_before" jsonb,
	"metric_after" jsonb,
	"reason" text
);
--> statement-breakpoint
CREATE INDEX "crew_jobs_video_id_idx" ON "crew_jobs" USING btree ("video_id");--> statement-breakpoint
CREATE INDEX "crew_jobs_role_started_at_idx" ON "crew_jobs" USING btree ("role","started_at");