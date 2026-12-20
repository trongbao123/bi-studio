import { dispatchNextRender } from "@/../pipeline/render-dispatch";
import { studioAiPaused } from "@/lib/ai/studio-pause";

/**
 * Kích hoạt render một video đã đủ ảnh vẽ: tôn trọng tạm dừng AI và giữ chỗ render như daily (không đẩy vượt trần job).
 * @param videoId - video đã đủ ảnh
 * @returns true nếu đã dispatch; false (tạm dừng, hết chỗ, GitHub từ chối) để nhả khoá và thử lại lượt sau
 */
export async function dispatchStudioRender(videoId: number): Promise<boolean> {
  const isPaused = await studioAiPaused().catch(() => true);
  if (isPaused) {
    return false;
  }

  const dispatchedId = await dispatchNextRender({ resumeId: videoId });

  return dispatchedId === videoId;
}
