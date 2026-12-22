CREATE TABLE "ai_call_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"job" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"outcome" text NOT NULL,
	"cause" text,
	"error_message" text,
	"duration_ms" integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX "ai_call_log_at_idx" ON "ai_call_log" USING btree ("at" DESC NULLS LAST);