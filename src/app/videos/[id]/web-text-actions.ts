"use server";

import { revalidatePath } from "next/cache";
import { attempt, type ActionState } from "@/app/actions";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { requestCliFallback } from "@/lib/web-text/queue";

/**
 * Chủ kênh bỏ chờ trình duyệt cho một video.
 * @param videoId - video đang chờ chữ
 * @returns kết quả hiện trên hộp Việc
 */
export async function webTextFallbackAction(videoId: number): Promise<ActionState> {
  const isAuthorized = await isStudioAuthorized();
  if (!isAuthorized) {
    return { error: "Cần đăng nhập." };
  }

  return attempt(async () => {
    await requestCliFallback({ videoId });
    revalidatePath("/videos", "layout");

    return "Đã chuyển sang AI dòng lệnh, video xếp hàng dựng.";
  });
}
