"use server";

import { z } from "zod";
import { eq } from "drizzle-orm";
import { SERIES_TAG } from "@/lib/cache-tags";
import { revalidatePath, updateTag } from "next/cache";
import { db } from "@/db";
import { series } from "@/db/schema";
import { isStudioAuthorized } from "@/lib/studio-auth";
import type { OwnerFeedbackResult } from "@/app/chapters/[id]/feedback-actions";

/** Pause requests set a desired state so retries remain safe. */
const pauseRequest = z.object({ seriesId: z.number().int().positive(), paused: z.boolean() });

/** Control automatic writing for this series only. */
export async function setSeriesAutoPausedAction(request: unknown): Promise<OwnerFeedbackResult> {
  try {
    if (!(await isStudioAuthorized())) return { ok: false, message: "Cần đăng nhập." };

    const parsed = pauseRequest.safeParse(request);
    if (!parsed.success) return { ok: false, message: "Trạng thái tự viết không hợp lệ." };

    const { seriesId, paused } = parsed.data;
    const updated = await db().update(series).set({ autopilot: !paused }).where(eq(series.id, seriesId)).returning({ id: series.id });
    if (!updated.length) return { ok: false, message: "Không tìm thấy truyện." };

    updateTag(SERIES_TAG);
    revalidatePath("/series");
    revalidatePath(`/series/${seriesId}`);
    const message = paused ? "Đã tạm dừng tự viết." : "Đã bật tự viết.";

    return { ok: true, message };
  } catch {
    return { ok: false, message: "Không lưu được trạng thái tự viết." };
  }
}
