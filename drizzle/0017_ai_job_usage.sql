CREATE TABLE IF NOT EXISTS "ai_job_usage" (
	"day" text NOT NULL,
	"job" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"calls" integer DEFAULT 0 NOT NULL,
	"failures" integer DEFAULT 0 NOT NULL,
	"quota_hits" integer DEFAULT 0 NOT NULL,
	"tokens_in" bigint,
	"tokens_out" bigint,
	"cost_micros" bigint,
	"duration_ms" bigint DEFAULT 0 NOT NULL,
	"gpu_seconds" double precision DEFAULT 0 NOT NULL,
	CONSTRAINT "ai_job_usage_day_job_provider_model" UNIQUE("day","job","provider","model")
);
