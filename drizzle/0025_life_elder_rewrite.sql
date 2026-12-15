CREATE TABLE "life_elder_rewrite_attempts" (
	"rewrite_date" date NOT NULL,
	"slot" integer NOT NULL,
	"chapter_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "life_elder_rewrite_daily_slot" UNIQUE("rewrite_date","slot"),
	CONSTRAINT "life_elder_rewrite_daily_chapter" UNIQUE("rewrite_date","chapter_id"),
	CONSTRAINT "life_elder_rewrite_slot_range" CHECK ("life_elder_rewrite_attempts"."slot" between 1 and 2)
);
--> statement-breakpoint
CREATE TABLE "life_elder_rewrites" (
	"chapter_id" integer PRIMARY KEY NOT NULL,
	"source" jsonb NOT NULL,
	"source_version" jsonb NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"claimed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "chapters" ADD COLUMN "elder_profile" jsonb;--> statement-breakpoint
ALTER TABLE "life_elder_rewrites" ADD CONSTRAINT "life_elder_rewrites_chapter_id_chapters_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."chapters"("id") ON DELETE cascade ON UPDATE no action;