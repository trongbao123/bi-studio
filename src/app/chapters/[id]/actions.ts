"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { attempt, setApprovedAction, type ActionState } from "@/app/actions";
import { db } from "@/db";
import { chapters, series } from "@/db/schema";
import { studioAiPaused } from "@/lib/ai/studio-pause";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { chapterToolCommand, type ChapterToolRequest } from "@/lib/story/chapter-commands";
import { isLifeStory } from "@/lib/story/life";
import { dispatchCommand } from "@/lib/story/videos";
import { saveOwnerChapterDraft } from "@/lib/story/chapter-edits";
import { ChapterDraftField } from "@/lib/story/enums/ChapterDraftField.enum";
import { parsePastedStory } from "@/lib/story/pasted-story";
import { getChapter } from "@/lib/story/service";
import { startLifeTarget } from "@/lib/story/life-target";

const PAUSED_MESSAGE = "AI đang tạm dừng. Bật lại AI để thực hiện thao tác này.";
const UNAUTHORIZED_MESSAGE = "Cần đăng nhập.";
const NOT_LIFE_MESSAGE = "Công cụ này chỉ dành cho truyện chuyện đời.";
const NO_GITHUB_MESSAGE = "Chưa cấu hình GitHub (GH_TOKEN/GH_REPO) — không gọi được Actions.";

async function assertLifeChapter(chapterId: number): Promise<void> {
  const [row] = await db().select({ genre: series.genre, content: chapters.content }).from(chapters).innerJoin(series, eq(series.id, chapters.seriesId)).where(eq(chapters.id, chapterId));
  if (!row) throw new Error("Không tìm thấy chương.");
  if (!isLifeStory(row)) throw new Error(NOT_LIFE_MESSAGE);
  if (!row.content.trim()) throw new Error("Chương chưa có nội dung — viết chương trước rồi mới dùng công cụ kịch bản.");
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

/**
 * Save a story pasted from a web AI, then approve it so the render starts.
 * @param chapterId - Unapproved chapter receiving the story
 * @param _ - Prior submission
 * @param form - Pasted plain text or JSON
 * @returns Approval message or error
 */
export async function pasteStoryAction(chapterId: number, _: ActionState, form: FormData): Promise<ActionState> {
  if (!(await isStudioAuthorized())) return { error: UNAUTHORIZED_MESSAGE };

  const saved = await attempt(async () => {
    const story = parsePastedStory(String(form.get(ChapterDraftField.Paste) ?? ""));
    const chapter = await getChapter(chapterId);
    const title = story.title ?? chapter.title;
    await saveOwnerChapterDraft({ chapterId, title, outline: chapter.outline, content: story.content });
    await startLifeTarget(chapterId);
  });
  if (saved.error) return saved;

  return setApprovedAction(chapterId, true);
}
