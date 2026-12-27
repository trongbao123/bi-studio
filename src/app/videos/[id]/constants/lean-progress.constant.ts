import { sql } from "drizzle-orm";
import { videos } from "@/db/schema";

/**
 * Tiến độ gọn cho trang: giữ `steps`, `scenes.long` (bỏ `prompt` từng cảnh), `sections` và `narrationSeconds`.
 * Trả null khi video chưa có tiến độ.
 */
export const LEAN_PROGRESS_SQL = sql`case when ${videos.progress} is null then null else jsonb_strip_nulls(jsonb_build_object(
  'steps', coalesce(${videos.progress}->'steps', '{}'::jsonb),
  'scenes', jsonb_build_object('long', (select coalesce(jsonb_agg(scene - 'prompt'), '[]'::jsonb)
    from jsonb_array_elements(case when jsonb_typeof(${videos.progress}->'scenes'->'long') = 'array' then ${videos.progress}->'scenes'->'long' else '[]'::jsonb end) scene)),
  'sections', ${videos.progress}->'sections',
  'narrationSeconds', ${videos.progress}->'narrationSeconds')) end`;
