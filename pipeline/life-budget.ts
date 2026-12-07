// Ngân sách thời gian + hạn số lượt của một lượt dựng video dài chuyện đời. Kênh lịch sử có ngân sách riêng
// (`history-scene-store.ts`) — module này chỉ phục vụ chuyện đời.
const MS_PER_MINUTE = 60_000;
/** Mặc định như kênh lịch sử: chừa thời gian ghép/phụ đề/QC/lưu cache trong trần 355 phút của job render.yml. */
const DEFAULT_BUDGET_MINUTES = 230;

/** Số phút ngân sách từ biến môi trường; trống, không phải số hoặc ≤ 0 thì coi là chưa cấu hình và dùng mặc định. */
function configuredBudgetMinutes(raw: string | undefined): number {
  const minutes = Number(raw);
  if (!raw?.trim() || !Number.isFinite(minutes) || minutes <= 0) return DEFAULT_BUDGET_MINUTES;
  return minutes;
}

/** Ngân sách phút của một lượt dựng video chuyện đời (đổi bằng biến môi trường `LIFE_RENDER_BUDGET_MINUTES`). */
export const LIFE_RENDER_BUDGET_MINUTES = configuredBudgetMinutes(process.env.LIFE_RENDER_BUDGET_MINUTES);

/** Số lượt liên tiếp không dựng thêm được cảnh nào trước khi bỏ cuộc và đánh `failed`. */
export const MAX_RENDER_ATTEMPTS = 3;

/** Lượt dựng đã chạy quá ngân sách phút kể từ `startedAt` (mốc ms) chưa. */
export function lifeBudgetExceeded(startedAt: number, now: number, budgetMinutes = LIFE_RENDER_BUDGET_MINUTES): boolean {
  return now - startedAt >= budgetMinutes * MS_PER_MINUTE;
}

/** Số cảnh đã dựng xong ở lượt này so với lượt trước, và số lượt không tiến bộ đã tích lũy. */
export type RenderProgress = { attempt: number; doneNow: number; doneBefore: number };

/**
 * Lượt kế của video dựng nhiều lượt: lượt nhích thêm cảnh thì giữ nguyên số lượt (video 650 cảnh cần nhiều lượt vẫn
 * đi tiếp); lượt không nhích hoặc lùi (cache mất) tính thêm 1, quá `MAX_RENDER_ATTEMPTS` thì bỏ cuộc để không đốt giờ máy vô hạn.
 */
export function nextRenderAttempt({ attempt, doneNow, doneBefore }: RenderProgress): { attempt: number; giveUp: boolean } {
  if (doneNow > doneBefore) return { attempt, giveUp: false };
  const nextAttempt = attempt + 1;
  return { attempt: nextAttempt, giveUp: nextAttempt > MAX_RENDER_ATTEMPTS };
}

/** Số lượt và số cảnh đã dựng xong lưu trên `videos.meta` sau lượt dựng trước (`renderAttempt`/`renderDoneScenes`). */
export type LifeRenderState = { attempt: number; doneBefore: number };

/** Đọc trạng thái nhiều lượt từ `videos.meta`; chưa có hoặc sai kiểu thì coi như lượt 1, chưa dựng cảnh nào. */
export function lifeRenderStateOf(meta: unknown): LifeRenderState {
  const stored = typeof meta === "object" && meta !== null ? (meta as Record<string, unknown>) : {};
  const attempt = Number(stored.renderAttempt);
  const doneBefore = Number(stored.renderDoneScenes);
  return {
    attempt: Number.isInteger(attempt) && attempt >= 1 ? attempt : 1,
    doneBefore: Number.isInteger(doneBefore) && doneBefore >= 0 ? doneBefore : 0,
  };
}

/**
 * Dừng êm giữa chừng vì hết ngân sách: còn cảnh chưa dựng, lượt sau dựng tiếp từ cache `.render`. Là
 * Lỗi thường (không kế thừa `QuotaExhaustedError`, để module này không kéo `@/lib/ai` lúc nạp); `renderVideo` và
 * lệnh CLI xử lý riêng như đường "trả về hàng đợi, thoát mã 0".
 */
export class LifeScenesPendingError extends Error {
  constructor(readonly done: number, readonly total: number) {
    super(`⏱ Lượt này dựng ${done}/${total} cảnh, còn ${total - done} cảnh — đẩy lượt kế tiếp.`);
  }
}
