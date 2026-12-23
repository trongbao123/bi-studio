import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { videos, type VideoMeta } from "@/db/schema";
import { withoutMetadataHold } from "./metadata-hold";

/** Metadata vừa làm lại và dòng video trước đó. */
interface RefreshedMeta {
  /** Video. */
  videoId: number;
  /** Metadata mới đã đạt kiểm định. */
  meta: VideoMeta;
  /** Meta và lý do đang lưu. */
  previous: { meta: VideoMeta | null; error: string | null };
}

/**
 * Lưu metadata làm lại; bản cũ đang bị giữ vì metadata thì bỏ luôn lý do đã hết đúng.
 * @param refreshed - Video, metadata mới và dòng cũ.
 */
export async function saveRefreshedMeta({ videoId, meta, previous }: RefreshedMeta): Promise<void> {
  const clearsHold = previous.meta?.metadataIssues && !meta.metadataIssues;
  const cleared = clearsHold ? { error: withoutMetadataHold(previous.error) } : {};
  await db().update(videos).set({ meta, ...cleared, updatedAt: new Date() }).where(eq(videos.id, videoId));
}

/**
 * @param ids - Video đang hiện trên trang.
 * @returns Video chưa đăng còn lỗi metadata, để hỏi lại khi đăng hàng loạt.
 */
export async function metadataPendingIds(ids: readonly number[]): Promise<number[]> {
  if (!ids.length) {
    return [];
  }

  const hasIssues = sql`jsonb_array_length(coalesce(${videos.meta}->'metadataIssues', '[]'::jsonb)) > 0`;
  const condition = and(inArray(videos.id, [...ids]), isNull(videos.youtubeVideoId), hasIssues);
  const rows = await db().select({ id: videos.id }).from(videos).where(condition);

  return rows.map((row) => row.id);
}
