// Viết lại truyện chuyện đời đang chờ dựng bằng prompt gọn + Gemini Neon (8/12/2026). Chỉ nhận video chưa dựng gì
// (không ảnh, không bước nào xong) — video đã vẽ/đọc theo truyện cũ mà viết lại thì phí lượt vẽ.
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series, videos } from "@/db/schema";
import { notify } from "@/lib/notify";
import { isLifeStory, lifeTargetWords } from "@/lib/story/life";
import { maxContinues } from "@/lib/story/prompts";
import { writeChapterStep } from "@/lib/story/service";
import { metaPatchSql, metaWithoutKeysSql } from "./video-meta";

/** Khoá app_settings giữ bản truyện cũ trước khi viết lại — khôi phục bằng tay nếu bản mới tệ hơn. */
export const rewriteBackupKey = (chapterId: number) => `life_rewrite_backup:${chapterId}`;

type Progress = { steps?: Record<string, { state?: string }> } | null;

/** Video chưa dựng gì: không có bước tiến độ nào xong và chưa có tài sản (ảnh/giọng) nào. */
export function untouchedByRender(video: { progress: unknown; assets: unknown }): boolean {
  const steps = Object.values((video.progress as Progress)?.steps ?? {});
  const assets = video.assets as Record<string, unknown> | null;
  return !steps.some((step) => step?.state === "done") && (!assets || Object.keys(assets).length === 0);
}

/** Viết lại từng video (tuần tự); video không hợp lệ thì bỏ qua kèm lý do. Lỗi một truyện không chặn truyện sau. */
export async function rewriteLifeStories(videoIds: number[]): Promise<void> {
  for (const videoId of videoIds) {
    try {
      console.log(await rewriteOne(videoId));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(`✗ Video #${videoId}: ${msg}`);
      await notify(`⚠️ Viết lại truyện video #${videoId} lỗi: ${msg.slice(0, 300)}`);
    }
  }
}

async function rewriteOne(videoId: number): Promise<string> {
  const [row] = await db()
    .select({ video: videos, chapter: chapters, series })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(eq(videos.id, videoId));
  if (!row) return `⏭ Video #${videoId}: không có`;
  const { video, chapter } = row;
  if (!isLifeStory(row.series)) return `⏭ Video #${videoId}: không phải chuyện đời`;
  if (video.status !== "queued") return `⏭ Video #${videoId}: đang ${video.status}, không viết lại`;
  if (!untouchedByRender(video)) return `⏭ Video #${videoId}: đã có ảnh/giọng theo truyện cũ — không viết lại`;
  const backup = { content: chapter.content, summary: chapter.summary, openingGate: chapter.openingGate };
  await db().insert(appSettings).values({ key: rewriteBackupKey(chapter.id), value: { ...backup, at: new Date().toISOString() } }).onConflictDoNothing();
  // Cờ slimRewriting: render hoãn nhận video này trong lúc chương đang trống/đang viết.
  await db().update(videos).set({ meta: metaPatchSql({ slimRewriting: true }) }).where(eq(videos.id, videoId));
  await db().update(chapters).set({ content: "", summary: "", status: "draft", openingGate: null, updatedAt: new Date() }).where(eq(chapters.id, chapter.id));
  let done: Awaited<ReturnType<typeof writeChapterStep>>;
  try {
    let step = await writeChapterStep(chapter.id, "start");
    for (let i = 0; i < maxContinues(lifeTargetWords(chapter.number)) && !step.enough; i++) step = await writeChapterStep(chapter.id, "continue");
    done = await writeChapterStep(chapter.id, "finish");
  } catch (e) {
    // Viết hỏng giữa chừng (hết lượt…) → trả bản cũ, video dựng như trước.
    await db().update(chapters).set({ ...backup, status: "approved", updatedAt: new Date() }).where(eq(chapters.id, chapter.id));
    await db().update(videos).set({ meta: metaWithoutKeysSql(["slimRewriting"]) }).where(eq(videos.id, videoId));
    throw new Error(`đã khôi phục bản cũ — ${e instanceof Error ? e.message : String(e)}`);
  }
  await db().update(chapters).set({ status: "approved", updatedAt: new Date() }).where(eq(chapters.id, chapter.id));
  await db().update(videos).set({ meta: metaPatchSql({ slimRewriteAt: new Date().toISOString() }) }).where(eq(videos.id, videoId));
  await db().update(videos).set({ meta: metaWithoutKeysSql(["slimRewriting"]) }).where(eq(videos.id, videoId));
  const line = `✍️ Viết lại truyện video #${videoId} (chương ${chapter.number}): ${done.words} từ${done.warning ? ` — ⚠ ${done.warning}` : ""}`;
  await notify(line);
  return line;
}
