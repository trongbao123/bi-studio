"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { attempt, rerenderAction, type ActionState } from "@/app/actions";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { studioAiPaused } from "@/lib/ai/studio-pause";
import { actionsRunsUrl, availableVideoTools, toolNeedsAi, videoToolCommand, type VideoToolId } from "@/lib/flow/video-tools";
import { isLifeStory } from "@/lib/story/life";
import { releaseRewriteLock, rewriteProgressIfPending } from "@/lib/story/rewrite-lock";
import { dispatchCommand } from "@/lib/story/videos";
import { isStudioAuthorized } from "@/lib/studio-auth";

const PAUSED_MESSAGE = "AI đang tạm dừng. Bật lại AI để thực hiện thao tác này.";
const KNOWN_TOOLS: readonly VideoToolId[] = ["requc", "rerender", "lifethumbs", "retitle", "doctorscore", "liferewrite", "lifecleanup", "unlock"];

export type VideoToolResult = ActionState & { runsUrl?: string };

async function loadToolInput(videoId: number) {
  const [row] = await db()
    .select({ chapterId: videos.chapterId, status: videos.status, uploadStatus: videos.uploadStatus, youtubeVideoId: videos.youtubeVideoId, meta: videos.meta, genre: series.genre })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(eq(videos.id, videoId));
  if (!row) return null;
  const pendingAssetCleanup = Boolean(row.meta?.pendingAssetCleanup);
  return { chapterId: row.chapterId, status: row.status, uploadStatus: row.uploadStatus, youtubeVideoId: row.youtubeVideoId, slimRewriting: Boolean(row.meta?.slimRewriting), pendingAssetCleanup, rewriteProgress: await rewriteProgressIfPending(videoId, pendingAssetCleanup), life: isLifeStory({ genre: row.genre }) };
}

async function unlockVideo(videoId: number): Promise<string> {
  await releaseRewriteLock(videoId);
  return "Đã bỏ khoá — video sẽ được nhận dựng ở lượt kế tiếp.";
}

async function dispatchTool(tool: Exclude<VideoToolId, "unlock">, videoId: number, chapterId: number): Promise<string> {
  if (toolNeedsAi(tool) && await studioAiPaused()) throw new Error(PAUSED_MESSAGE);
  if (tool === "rerender") {
    const result = await rerenderAction(videoId);
    if (result.error) throw new Error(result.error);
  } else if (!(await dispatchCommand(videoToolCommand(tool, videoId, chapterId)!))) {
    throw new Error("Chưa cấu hình GitHub (GH_TOKEN/GH_REPO) — không gọi được Actions.");
  }
  return "Đã gửi lệnh — chạy trên GitHub Actions.";
}

/**
 * Chạy một công cụ của video từ web. Tham số đến từ client nên phải kiểm lại: đăng nhập, id, tên công cụ,
 * và công cụ đó còn hợp lệ với trạng thái video lúc này (trang có thể đã cũ).
 */
export async function runVideoToolAction(videoId: number, tool: VideoToolId): Promise<VideoToolResult> {
  if (!(await isStudioAuthorized())) return { error: "Cần đăng nhập." };
  if (!Number.isSafeInteger(videoId) || videoId <= 0) return { error: "ID video không hợp lệ." };
  if (!KNOWN_TOOLS.includes(tool)) return { error: "Công cụ không tồn tại." };
  const result = await attempt(async () => {
    const input = await loadToolInput(videoId);
    if (!input) throw new Error("Không tìm thấy video.");
    if (!availableVideoTools(input).includes(tool)) throw new Error("Video đang ở trạng thái không dùng được công cụ này. Tải lại trang để xem việc hợp lệ.");
    const message = tool === "unlock" ? await unlockVideo(videoId) : await dispatchTool(tool, videoId, input.chapterId);
    revalidatePath("/videos", "layout");
    return message;
  });
  return result.ok && tool !== "unlock" ? { ...result, runsUrl: actionsRunsUrl(process.env.GH_REPO) ?? undefined } : result;
}
