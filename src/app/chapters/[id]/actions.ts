"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { attempt, type ActionState } from "@/app/actions";
import { db } from "@/db";
import { chapters, series } from "@/db/schema";
import { studioAiPaused } from "@/lib/ai/studio-pause";
import { canRewriteLifeStory, REWRITE_UNAVAILABLE_MESSAGE } from "@/lib/flow/video-tools";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { chapterToolCommand, type ChapterToolRequest } from "@/lib/story/chapter-commands";
import { isLifeStory } from "@/lib/story/life";
import { releaseRewriteLock } from "@/lib/story/rewrite-lock";
import { chapterMainVideo } from "@/lib/story/series-view";
import { dispatchCommand } from "@/lib/story/videos";

const PAUSED_MESSAGE = "AI đang tạm dừng. Bật lại AI để thực hiện thao tác này.";
const UNAUTHORIZED_MESSAGE = "Cần đăng nhập.";
const NOT_LIFE_MESSAGE = "Công cụ này chỉ dành cho truyện chuyện đời.";
const NO_GITHUB_MESSAGE = "Chưa cấu hình GitHub (GH_TOKEN/GH_REPO) — không gọi được Actions.";
const NO_VIDEO_MESSAGE = "Chương chưa có video — dùng “AI viết lại” ở đầu trang thay vì viết lại truyện.";

async function assertLifeChapter(chapterId: number): Promise<void> {
  const [row] = await db().select({ genre: series.genre }).from(chapters).innerJoin(series, eq(series.id, chapters.seriesId)).where(eq(chapters.id, chapterId));
  if (!row) throw new Error("Không tìm thấy chương.");
  if (!isLifeStory(row)) throw new Error(NOT_LIFE_MESSAGE);
}

async function sendCommand(request: ChapterToolRequest): Promise<void> {
  if (await studioAiPaused()) throw new Error(PAUSED_MESSAGE);
  if (!(await dispatchCommand(chapterToolCommand(request)))) throw new Error(NO_GITHUB_MESSAGE);
}

/** Chấm lại Script Doctor cho chương chuyện đời (không sửa truyện, chỉ ghi điểm mới). */
export async function rescoreChapterAction(chapterId: number): Promise<ActionState> {
  if (!(await isStudioAuthorized())) return { error: UNAUTHORIZED_MESSAGE };
  return attempt(async () => {
    await assertLifeChapter(chapterId);
    await sendCommand({ tool: "doctorscore", chapterId });
    revalidatePath(`/chapters/${chapterId}`);
    return "Đã gửi lệnh chấm lại kịch bản — vài phút sau tải lại trang để xem điểm mới.";
  });
}

/** Chạy thử Story Architect cho chương: chỉ xem Architect sẽ chọn gì, không lưu gì vào truyện. */
export async function architectDryAction(chapterId: number): Promise<ActionState> {
  if (!(await isStudioAuthorized())) return { error: UNAUTHORIZED_MESSAGE };
  return attempt(async () => {
    await assertLifeChapter(chapterId);
    await sendCommand({ tool: "architectdry", chapterId });
    return "Đã gửi lệnh chạy thử Story Architect — kết quả hiện ở nhật ký lượt chạy.";
  });
}

/** Viết lại truyện chuyện đời qua video của chương: chương tạm trống, ảnh/giọng cũ của video bị làm lại. */
export async function rewriteChapterAction(chapterId: number): Promise<ActionState> {
  if (!(await isStudioAuthorized())) return { error: UNAUTHORIZED_MESSAGE };
  return attempt(async () => {
    await assertLifeChapter(chapterId);
    const video = await chapterMainVideo(chapterId);
    if (!video) throw new Error(NO_VIDEO_MESSAGE);
    if (!canRewriteLifeStory({ status: video.status, youtubeVideoId: video.youtubeVideoId, slimRewriting: video.rewriteHeld, pendingAssetCleanup: video.pendingAssetCleanup, rewriteProgress: video.rewriteProgress, life: true })) throw new Error(REWRITE_UNAVAILABLE_MESSAGE);
    await sendCommand({ tool: "liferewrite", videoId: video.id });
    revalidatePath(`/chapters/${chapterId}`);
    return "Đã gửi lệnh viết lại truyện — video của chương chờ viết lại xong mới dựng.";
  });
}

/** Bỏ khoá hàng dựng: video của chương thôi chờ viết lại và được render nhận như thường. */
export async function releaseRewriteHoldAction(chapterId: number): Promise<ActionState> {
  if (!(await isStudioAuthorized())) return { error: UNAUTHORIZED_MESSAGE };
  return attempt(async () => {
    const video = await chapterMainVideo(chapterId);
    if (!video) throw new Error(NO_VIDEO_MESSAGE);
    await releaseRewriteLock(video.id);
    revalidatePath(`/chapters/${chapterId}`);
    return "Đã bỏ khoá — video sẽ được dựng ở lượt chạy tới.";
  });
}
