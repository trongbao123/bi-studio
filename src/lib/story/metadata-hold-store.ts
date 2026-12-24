import { eq } from "drizzle-orm";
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
