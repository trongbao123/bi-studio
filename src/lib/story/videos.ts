import { and, eq, sql } from "drizzle-orm";
import { studioAiPaused } from "@/lib/ai/studio-pause";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { newVideoFormat } from "./visual-format";
import { metaWithoutKeysSql } from "@/../pipeline/video-meta";

/**
 * Bỏ cờ `slimRewriting` của video đang giữ vì liferewrite viết xong mà chưa qua cổng kịch bản (life-rewrite.ts:settleRewrittenChapter).
 * Trả id video được nhả, hoặc null khi chương không có video nào đang giữ.
 */
async function releaseHeldRewrite(chapterId: number): Promise<number | null> {
  const released = await db()
    .update(videos)
    .set({ meta: metaWithoutKeysSql(["slimRewriting"]) })
    .where(and(eq(videos.chapterId, chapterId), sql`${videos.meta}->>'slimRewriting' = 'true'`))
    .returning({ id: videos.id });
  return released[0]?.id ?? null;
}

/**
 * Đưa video của chương vào hàng dựng và báo GitHub Actions render (không có GH_TOKEN thì job hằng ngày sẽ nhặt).
 * Chương có video đang giữ vì liferewrite thì nhả đúng video đó; còn lại tạo bản ghi `queued` mới.
 */
export async function queueVideo(chapterId: number) {
  const videoId = (await releaseHeldRewrite(chapterId)) ?? (await insertQueuedVideo(chapterId));
  if (!(await studioAiPaused().catch(() => true))) await dispatchRender(videoId);
  return videoId;
}

async function insertQueuedVideo(chapterId: number): Promise<number> {
  const [owner] = await db().select({ channel: series.channel, genre: series.genre })
    .from(chapters).innerJoin(series, eq(chapters.seriesId, series.id)).where(eq(chapters.id, chapterId));
  if (!owner) {
    throw new Error(`Không tìm thấy bộ truyện của chương ${chapterId}.`);
  }

  const visualFormat = newVideoFormat(owner);
  const [v] = await db().insert(videos).values({ chapterId, visualFormat }).returning({ id: videos.id });
  return v.id;
}

export function dispatchRender(videoId: number) {
  return dispatch("render.yml", videoId);
}

/** Đăng lại YouTube từ file đã render (workflow publish.yml). */
export function dispatchPublish(videoId: number) {
  return dispatch("publish.yml", videoId);
}

/** Lệnh CLI của pipeline (render.ts) chạy trên GitHub Actions, vd "historyscript:9", "factcheck:120". */
export function dispatchCommand(command: string) {
  return dispatch("render.yml", command);
}

/** Quét xu hướng YouTube (render.yml với video_id = "trends"). */
export function dispatchTrends() {
  return dispatch("render.yml", "trends");
}

async function dispatch(workflow: string, videoId: number | string) {
  const token = process.env.GH_TOKEN;
  const repo = process.env.GH_REPO;
  if (!token || !repo || process.env.GITHUB_ACTIONS) return false;
  const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    body: JSON.stringify({ ref: "main", inputs: { video_id: String(videoId) } }),
  });
  if (!res.ok) throw new Error(`Không gọi được GitHub Actions: ${res.status} ${await res.text()}`);
  return true;
}
