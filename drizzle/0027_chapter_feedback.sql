CREATE TABLE "chapter_feedback" (
	"id" serial PRIMARY KEY NOT NULL,
	"chapter_id" integer NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"used_at" timestamp with time zone,
	CONSTRAINT "chapter_feedback_body_length" CHECK (char_length("chapter_feedback"."body") between 1 and 4000)
);
--> statement-breakpoint
ALTER TABLE "chapter_feedback" ADD CONSTRAINT "chapter_feedback_chapter_id_chapters_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."chapters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chapter_feedback_history" ON "chapter_feedback" USING btree ("chapter_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);