ALTER TABLE "videos" ADD COLUMN "radio_clip_ids" integer[] NOT NULL DEFAULT '{}';
--> statement-breakpoint
UPDATE "videos" v
SET "radio_clip_ids" = ARRAY(
  SELECT element::integer
  FROM jsonb_array_elements_text(v.meta->'radioClipIds') WITH ORDINALITY AS segment(element, position)
  ORDER BY position
)
WHERE jsonb_typeof(v.meta->'radioClipIds') = 'array';
