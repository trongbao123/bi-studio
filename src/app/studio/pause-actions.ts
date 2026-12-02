"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/app/actions";
import { setStudioAiPaused } from "@/lib/ai/studio-pause";
import { isStudioAuthorized } from "@/lib/studio-auth";

/** Áp dụng trạng thái AI đã chọn trên toàn Studio. Gửi lại cùng giá trị không đảo trạng thái. */
export async function setStudioAiPauseAction(paused: unknown): Promise<ActionState> {
  if (!(await isStudioAuthorized())) return { error: "Cần đăng nhập." };
  if (typeof paused !== "boolean") return { error: "Trạng thái AI không hợp lệ." };

  try {
    await setStudioAiPaused(paused);
  } catch {
    return { error: "Không lưu được trạng thái AI. Vui lòng thử lại." };
  }

  revalidatePath("/studio", "layout");
  return { ok: paused ? "Đã tạm dừng AI." : "Đã cho phép AI tiếp tục." };
}
