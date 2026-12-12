// Viết lại truyện chuyện đời đang chờ dựng bằng prompt gọn + Gemini Neon (8/12/2026). Chỉ nhận video chưa dựng gì
// (không ảnh, không bước nào xong) — video đã vẽ/đọc theo truyện cũ mà viết lại thì phí lượt vẽ.
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series, videos, type Chapter } from "@/db/schema";
import { notify, WEB_URL } from "@/lib/notify";
import { isLifeStory, lifeTargetWords } from "@/lib/story/life";
import { maxContinues } from "@/lib/story/prompts";
import { hasUnresolvedOpeningGate, writeChapterStep } from "@/lib/story/service";
import { discardRenderLeftovers } from "./render-leftovers";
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

/**
 * Viết lại từng video (tuần tự); video không hợp lệ thì bỏ qua kèm lý do. Lỗi một truyện không chặn truyện sau.
 * Id có tiền tố "!" = ép viết lại cả video đã dựng dở (chủ kênh chọn): xoá tiến độ/tài sản cũ để lần dựng sau làm lại
 * từ đầu theo truyện mới: sau khi viết xong, tự xoá release + cache Actions của video (render.ts khôi phục ảnh/giọng từ đó; để lại thì truyện mới bị dựng bằng ảnh truyện cũ). Viết hỏng thì không xoá gì.
 */
export async function rewriteLifeStories(targets: string[]): Promise<void> {
  for (const target of targets) {
    const force = target.startsWith("!");
    const videoId = Number(target.replace(/^!/, ""));
    try {
      console.log(await rewriteOne(videoId, force));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(`✗ Video #${videoId}: ${msg}`);
      await notify(`⚠️ Viết lại truyện video #${videoId} lỗi: ${msg.slice(0, 300)}`);
    }
  }
}

async function rewriteOne(videoId: number, force: boolean): Promise<string> {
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
  if (video.youtubeVideoId) return `⏭ Video #${videoId}: đã đăng YouTube, không viết lại`;
  if (!force && !untouchedByRender(video)) return `⏭ Video #${videoId}: đã có ảnh/giọng theo truyện cũ — không viết lại`;
  const backup = { content: chapter.content, summary: chapter.summary, openingGate: chapter.openingGate, status: chapter.status };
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
    await db().update(chapters).set({ ...backup, updatedAt: new Date() }).where(eq(chapters.id, chapter.id));
    if (!video.meta?.slimRewriting) await db().update(videos).set({ meta: metaWithoutKeysSql(["slimRewriting"]) }).where(eq(videos.id, videoId));
    throw new Error(`đã khôi phục bản cũ — ${e instanceof Error ? e.message : String(e)}`);
  }
  if (force) {
    const cleared = await clearOldRenderState(videoId);
    if (cleared) return cleared;
  }
  return settleRewrittenChapter({ videoId, chapter, done });
}

/**
 * Sau khi viết xong bản ép (khoá `slimRewriting` còn bật): xoá release + cache Actions rồi tiến độ/tài sản trong DB.
 * Xoá lỗi thì giữ khoá, báo chủ kênh chạy lại và trả dòng báo (không chốt chương); xoá xong trả null.
 */
async function clearOldRenderState(videoId: number): Promise<string | null> {
  try {
    await discardRenderLeftovers(videoId);
  } catch (e) {
    const line = `⚠️ Viết lại truyện video #${videoId}: chưa xoá được ảnh cũ (${(e instanceof Error ? e.message : String(e)).slice(0, 200)}) — giữ khoá, chạy lại liferewrite:!${videoId}`;
    await notify(line);
    return line;
  }
  await db().update(videos).set({ progress: { steps: {} }, assets: {}, error: null }).where(eq(videos.id, videoId));
  return null;
}

/** Đầu vào `settleRewrittenChapter`: chương vừa viết lại xong và kết quả lượt KẾT của nó. */
type SettleRewriteInput = { videoId: number; chapter: Pick<Chapter, "id" | "number">; done: Awaited<ReturnType<typeof writeChapterStep>> };

/**
 * Chốt sau khi viết lại xong. Cổng mở đầu/kịch bản chưa qua (blocked/pending) thì GIỮ chương ở "draft" — không tự duyệt —
 * và giữ cờ `slimRewriting` để render không nhận video, báo Telegram chờ chủ kênh xem (duyệt tay → `queueVideo` nhả đúng video này); qua cổng thì duyệt và nhả video như thường.
 */
export async function settleRewrittenChapter({ videoId, chapter, done }: SettleRewriteInput): Promise<string> {
  if (hasUnresolvedOpeningGate([done])) {
    const held = `⏸️ Viết lại truyện video #${videoId} (chương ${chapter.number}) chưa qua cổng kịch bản${done.warning ? ` — ${done.warning}` : ""} — GIỮ bản nháp, chưa dựng, chờ chủ kênh xem 👉 ${WEB_URL}/chapters/${chapter.id}`;
    await notify(held);
    return held;
  }
  await db().update(chapters).set({ status: "approved", updatedAt: new Date() }).where(eq(chapters.id, chapter.id));
  await db().update(videos).set({ meta: metaPatchSql({ slimRewriteAt: new Date().toISOString() }) }).where(eq(videos.id, videoId));
  await db().update(videos).set({ meta: metaWithoutKeysSql(["slimRewriting"]) }).where(eq(videos.id, videoId));
  const line = `✍️ Viết lại truyện video #${videoId} (chương ${chapter.number}): ${done.words} từ${done.warning ? ` — ⚠ ${done.warning}` : ""}`;
  await notify(line);
  return line;
}
