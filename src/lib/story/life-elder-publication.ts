import { sql } from "drizzle-orm";
import { videos } from "@/db/schema";

/*
 * Columns are written as `${videos}.x`: Drizzle drops the table name of `${videos.x}` in a single-table select, and inside the
 * subqueries a bare "id" then binds to the subquery row, which held every video as soon as one was superseded (25/12/2026, #10107).
 */

/** Rewrite approval authorizes rendering. Publication of the replacement or a compilation requires its own owner action. */
export const elderManualPublication = sql<boolean>`(exists (select 1 from life_elder_rewrites rewrite
  where rewrite.chapter_id=${videos}.chapter_id or exists (
    select 1 from videos part where part.chapter_id=rewrite.chapter_id
    and coalesce(${videos}.meta->'compilation'->'videoIds','[]'::jsonb) @> jsonb_build_array(part.id)
  )) or exists (
    select 1 from chapter_feedback f where f.used_at is not null and (
      f.chapter_id=${videos}.chapter_id or exists (select 1 from videos part where part.chapter_id=f.chapter_id
        and coalesce(${videos}.meta->'compilation'->'videoIds','[]'::jsonb) @> jsonb_build_array(part.id))
    )
  ))`;

/** Active chapter holds and frozen original member IDs cannot authorize a public export. */
export const elderPublicationHeld = sql<boolean>`(
  exists (select 1 from videos previous where previous.meta->>'ownerFeedbackSuperseded'='true' and
    (previous.id=${videos}.id or coalesce(${videos}.meta->'compilation'->'videoIds','[]'::jsonb) @> jsonb_build_array(previous.id)))
  or exists (select 1 from videos held where held.meta->>'slimRewriting'='true' and (
    (held.meta->>'elderRewriteState' in ('pending','generating','awaiting_approval','conflict','failed') and (
      held.chapter_id=${videos}.chapter_id or exists (select 1 from videos part where part.chapter_id=held.chapter_id
        and coalesce(${videos}.meta->'compilation'->'videoIds','[]'::jsonb) @> jsonb_build_array(part.id))
    ))
    or coalesce(${videos}.meta->'compilation'->'videoIds','[]'::jsonb) @> jsonb_build_array(held.id)
  ))
  or exists (select 1 from life_elder_rewrites rewrite,
    lateral jsonb_array_elements(coalesce(rewrite.source->'videos','[]'::jsonb)) original
    where (original->>'id')::int=${videos}.id
      or coalesce(${videos}.meta->'compilation'->'videoIds','[]'::jsonb) @> jsonb_build_array((original->>'id')::int))
  or exists (select 1 from life_elder_rewrites rewrite,
    lateral jsonb_array_elements(coalesce(rewrite.source_version->'revokedReplacementVideoIds','[]'::jsonb)) revoked
    where revoked.value=to_jsonb(${videos}.id)
      or coalesce(${videos}.meta->'compilation'->'videoIds','[]'::jsonb) @> jsonb_build_array(revoked.value))
)`;
