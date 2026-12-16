"use server";

import { and, desc, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { OWNER_FEEDBACK_MAX_LENGTH } from "@/lib/story/constants/owner-feedback.constant";
import { db } from "@/db";
import { chapterFeedback, chapters } from "@/db/schema";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { studioAiPaused } from "@/lib/ai/studio-pause";
import { dispatchCommand } from "@/lib/story/videos";

/** Owner mutations expose only safe operator messages. */
export interface OwnerFeedbackResult {
  /** Whether the requested mutation completed. */
  ok: boolean;
  /** Safe feedback for the owner. */
  message: string;
}
/** Validate identities at the server boundary. */
const chapterRequest = z.object({ chapterId: z.number().int().positive() });
/** Keep feedback nonempty and bounded before persistence. */
const feedbackRequest = chapterRequest.extend({ body: z.string().trim().min(1).max(OWNER_FEEDBACK_MAX_LENGTH) });

/** Save owner guidance independently from the rewrite request. */
export async function saveChapterFeedbackAction(request: unknown): Promise<OwnerFeedbackResult> {
  try {
    if (!(await isStudioAuthorized())) return { ok: false, message: "Cần đăng nhập." };

    const parsed = feedbackRequest.safeParse(request);
    if (!parsed.success) return { ok: false, message: "Nhập góp ý hợp lệ (tối đa 4.000 ký tự)." };

    const [chapter] = await db().select({ id: chapters.id }).from(chapters).where(eq(chapters.id, parsed.data.chapterId)).limit(1);
    if (!chapter) return { ok: false, message: "Không tìm thấy chương." };

    await db().insert(chapterFeedback).values(parsed.data);
    revalidatePath(`/chapters/${parsed.data.chapterId}`);
    revalidatePath("/videos");
    return { ok: true, message: "Đã lưu góp ý." };
  } catch {
    return { ok: false, message: "Không lưu được góp ý. Vui lòng thử lại." };
  }
}

/** Dispatch the latest unused feedback; only the worker may consume it. */
export async function rewriteChapterWithFeedbackAction(request: unknown): Promise<OwnerFeedbackResult> {
  try {
    if (!(await isStudioAuthorized())) return { ok: false, message: "Cần đăng nhập." };

    const parsed = chapterRequest.safeParse(request);
    if (!parsed.success) return { ok: false, message: "Chương không hợp lệ." };

    if (await studioAiPaused()) return { ok: false, message: "AI đang tạm dừng." };

    const [feedback] = await db().select().from(chapterFeedback)
      .where(and(eq(chapterFeedback.chapterId, parsed.data.chapterId), isNull(chapterFeedback.usedAt)))
      .orderBy(desc(chapterFeedback.createdAt), desc(chapterFeedback.id)).limit(1);
    if (!feedback) return { ok: false, message: "Lưu góp ý mới trước khi viết lại." };

    const command = `ownerrewrite:${parsed.data.chapterId}+${feedback.id}`;
    const dispatched = await dispatchCommand(command);
    if (!dispatched) return { ok: false, message: "Không gửi được lệnh viết lại. Kiểm tra cấu hình GitHub." };

    revalidatePath(`/chapters/${parsed.data.chapterId}`);
    return { ok: true, message: "Đã gửi yêu cầu viết lại theo góp ý mới nhất." };
  } catch {
    return { ok: false, message: "Không gửi được yêu cầu viết lại. Vui lòng thử lại." };
  }
}
