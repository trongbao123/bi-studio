ALTER TYPE "public"."video_status" ADD VALUE IF NOT EXISTS 'awaiting_approval';--> statement-breakpoint
ALTER TYPE "public"."video_status" ADD VALUE IF NOT EXISTS 'held';--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "qc" jsonb;