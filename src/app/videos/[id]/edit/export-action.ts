"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { RadioEditConflict } from "@/lib/radio-editor/storage-error";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { enqueueRadioExport, type QueueRadioExportInput } from "@/lib/radio-editor/export";

/** Chỉ gửi snapshot đã ghi vào hàng đợi, tránh chạy FFmpeg trong request. */
export async function queueRadioExport(draft: QueueRadioExportInput) {
  if (!await isStudioAuthorized()) {
    throw new Error("Cần đăng nhập Studio.");
  }

  const request = z.strictObject({ videoId: z.int().positive(), revision: z.int().nonnegative() }).parse(draft);
  try {
    await enqueueRadioExport(request);
  } catch (error) {
    if (error instanceof RadioEditConflict) {
      throw error;
    }

    throw new Error("Không thể xếp hàng xuất video.");
  }
  revalidatePath(`/videos/${request.videoId}/edit`);

  return { message: "Đã xếp hàng xuất video." };
}
