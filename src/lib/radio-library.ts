import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, radioClips, videos } from "@/db/schema";
import type { RadioLibraryClip } from "@/lib/radio-library-types";
import type { RadioScene } from "../../pipeline/enums/RadioScene.enum";

/** Một hàng cho mỗi cặp clip/video, kể cả khi video chọn clip đó ở nhiều đoạn. */
interface RadioUsageRow {
  /** ID clip đã chọn cho đoạn. */
  clip_id: number;
  /** Khóa video Studio. */
  video_id: number;
  /** Tên video đã dựng. */
  title: string;
  /** Số đoạn dùng clip trong video. */
  uses: number;
  [column: string]: unknown;
}

/** Thống kê từ ID đã lưu lúc render, nên đổi bối cảnh vẫn giữ đúng lịch sử. */
export async function listRadioClips(scene?: RadioScene): Promise<RadioLibraryClip[]> {
  const sceneFilter = scene ? eq(radioClips.scene, scene) : undefined;
  const clips = await db().select().from(radioClips).where(sceneFilter).orderBy(asc(radioClips.scene), asc(radioClips.id));
  const usageFilter = scene ? sql`rc.scene = ${scene}` : sql`true`;
  const usage = await db().execute<RadioUsageRow>(sql`
    select rc.id as clip_id, v.id as video_id, coalesce(nullif(v.meta->>'title', ''), c.title) as title,
           count(*)::int as uses
      from ${videos} v join ${chapters} c on c.id = v.chapter_id
      cross join lateral unnest(v.radio_clip_ids) used(id)
      join ${radioClips} rc on rc.id = used.id
     where ${usageFilter}
     group by rc.id, v.id, c.title order by v.id desc
  `);
  const byId = new Map<number, RadioLibraryClip>();
  for (const clip of clips) {
    byId.set(clip.id, { ...clip, pageUrl: `https://pixabay.com/videos/id-${clip.id}/`, usageCount: 0, videos: [] });
  }
  for (const row of usage) {
    const clip = byId.get(row.clip_id);
    if (clip) {
      clip.videos.push({ id: row.video_id, title: row.title });
      clip.usageCount += row.uses;
    }
  }

  return Array.from(byId.values());
}
