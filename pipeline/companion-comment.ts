// Bình luận link bản dài dưới mỗi Short bù của video cũ (companion.legacyPublic).
// YouTube Data API không có chức năng ghim bình luận (comments: delete/insert/list/setModerationStatus/update;
// commentThreads không có trường pin) nên chỉ ĐĂNG bình luận bằng tài khoản kênh — ghim phải làm tay trong Studio.
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { clipsAwaitingLinkComment, longVideoLinkComment } from "@/lib/companion-legacy";
import { accessToken, getYoutubeAuth } from "@/lib/youtube";
import { postComment } from "./comment";

const isLegacyCompanion = sql`${videos.meta}->'companionShort'->>'legacyPublic' = 'true'`;

/** Đánh dấu đúng một clip đã bình luận, không đụng phần còn lại của companionShort (ghi đè cả khối dễ mất trạng thái clip khác). */
async function markCommented(videoId: number, clipIndex: number): Promise<void> {
  const path = `{companionShort,clips,${clipIndex},commentedAt}`;
  await db().update(videos)
    .set({ meta: sql`jsonb_set(${videos.meta}, ${path}::text[], to_jsonb(${new Date().toISOString()}::text))` })
    .where(eq(videos.id, videoId));
}

/**
 * Đăng bình luận link bản dài cho Short bù đã tới giờ công khai. Mỗi video chỉ thử tiếp clip sau khi clip trước thành công,
 * nên lỗi vĩnh viễn (tắt bình luận…) tốn tối đa một lần gọi (50 unit) mỗi video mỗi lượt. Không ném lỗi.
 */
export async function commentOnLegacyCompanionShorts(now = new Date()): Promise<void> {
  const rows = await db()
    .select({ id: videos.id, meta: videos.meta, channel: series.channel })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(isLegacyCompanion);
  for (const row of rows) {
    const companion = row.meta?.companionShort;
    const pending = clipsAwaitingLinkComment(companion, now);
    if (!companion || !pending.length) continue;
    const auth = await getYoutubeAuth(row.channel).catch(() => null);
    if (!auth) continue;
    const token = await accessToken(auth.refreshToken);
    for (const { index, clip } of pending) {
      const error = await postComment(token, clip.youtubeId!, longVideoLinkComment(companion.youtubeId));
      if (error) {
        console.warn(`  ⚠ Không bình luận được Short youtu.be/${clip.youtubeId} của #${row.id}: ${error}`);
        break;
      }
      await markCommented(row.id, index);
      console.log(`  Đã bình luận link bản dài dưới Short youtu.be/${clip.youtubeId} (#${row.id}) — ghim phải làm tay, API không có`);
    }
  }
}
