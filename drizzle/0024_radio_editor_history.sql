CREATE TABLE "radio_edit_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"video_id" integer NOT NULL,
	"revision" integer NOT NULL,
	"source_asset_id" bigint,
	"segment_index" integer NOT NULL,
	"change" jsonb NOT NULL,
	"actor" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"undo_revision" integer,
	CONSTRAINT "radio_edit_history_video_revision" UNIQUE("video_id","revision"),
	CONSTRAINT "radio_edit_history_video_undo" UNIQUE("video_id","undo_revision")
);
--> statement-breakpoint
ALTER TABLE "radio_edit_history" ADD CONSTRAINT "radio_edit_history_video_id_videos_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."videos"("id") ON DELETE cascade ON UPDATE no action;