import { sql } from "drizzle-orm";
import { videos } from "@/db/schema";

/** Rewrite approval authorizes rendering. Publication of the replacement or a compilation requires its own owner action. */
export const elderManualPublication = sql<boolean>`exists (select 1 from life_elder_rewrites rewrite
  where rewrite.chapter_id=${videos.chapterId} or exists (
    select 1 from videos part where part.chapter_id=rewrite.chapter_id
    and coalesce(${videos.meta}->'compilation'->'videoIds','[]'::jsonb) @> jsonb_build_array(part.id)
  ))`;
