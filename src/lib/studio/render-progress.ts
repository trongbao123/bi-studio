import { normalizeProgress } from "@/lib/flow/progress";

const MS_PER_MINUTE = 60_000;
/** Pipeline ghi tiến độ ~2 giây/lần nên quá ngần này phút không nhích là nghi kẹt — dải "đang dựng" tô giọng cảnh báo. */
export const RENDER_IDLE_WARN_MINUTES = 30;

/** Bước dựng đang chạy (khoá `NodeId` trong `videos.progress`) và số phút kể từ dòng log cuối của bước đó. */
export type RenderStage = { step: string; idleMinutes: number };

type RenderStageInput = { progress: unknown; updatedAt: Date; now: Date };

/**
 * Mốc "lần nhích cuối" của một bước: dòng log cuối. KHÔNG dùng `updatedAt` làm mốc chính vì nhịp tim của render
 * ghi lại `updatedAt` mỗi phút — bước treo 2 giờ vẫn hiện 0 phút. Chưa có log (hoặc `at` hỏng) thì mới lùi về `updatedAt`.
 */
function lastMovementAt(log: { at: string }[], updatedAt: Date): number {
  const lastLogAt = Date.parse(log.at(-1)?.at ?? "");
  return Number.isNaN(lastLogAt) ? updatedAt.getTime() : lastLogAt;
}

/**
 * Bước ĐẦU TIÊN đang chạy của một video `rendering`, hoặc `null` khi `progress` thiếu/sai dạng/không có bước nào
 * `run` — dải "đang dựng" khi đó không hiện video này thay vì đoán bước.
 */
export function renderStage({ progress, updatedAt, now }: RenderStageInput): RenderStage | null {
  const running = Object.entries(normalizeProgress(progress).steps).find(([, step]) => step?.state === "run");
  if (!running) return null;
  const [step, stepProgress] = running;
  const idleMinutes = Math.max(0, Math.floor((now.getTime() - lastMovementAt(stepProgress!.log, updatedAt)) / MS_PER_MINUTE));
  return { step, idleMinutes };
}
