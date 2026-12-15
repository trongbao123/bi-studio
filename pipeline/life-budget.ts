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

/**
 * Mốc ms của đầu tiến trình (lúc nạp module — rất sớm, trước mọi việc tốn giờ). Ngân sách đo từ đây, không từ lúc
 * claim video: job daily dựng tại chỗ video thứ 3 có thể đã chạy ~230 phút, nếu đo từ lúc claim thì video đó bị
 * cắt ở phút 355 của job.
 */
export const RENDER_PROCESS_STARTED_AT = Date.now();

/** Lượt dựng đã chạy quá ngân sách phút kể từ `startedAt` (mốc ms) chưa. */
export function lifeBudgetExceeded(startedAt: number, now: number, budgetMinutes = LIFE_RENDER_BUDGET_MINUTES): boolean {
  return now - startedAt >= budgetMinutes * MS_PER_MINUTE;
}

/** Số cảnh đã dựng xong ở lượt này so với lượt trước, và số lượt không tiến bộ đã tích lũy. */
export type RenderProgress = { attempt: number; doneNow: number; doneBefore: number };

/**
 * Lượt kế của video dựng nhiều lượt, đếm số lượt LIÊN TIẾP không tiến bộ: lượt nhích thêm cảnh đưa bộ đếm về 1 (video
 * 650 cảnh cần nhiều lượt vẫn đi tiếp); lượt không nhích hoặc lùi (cache mất) tính thêm 1, quá `MAX_RENDER_ATTEMPTS`
 * thì bỏ cuộc để không đốt giờ máy vô hạn.
 */
export function nextRenderAttempt({ attempt, doneNow, doneBefore }: RenderProgress): { attempt: number; giveUp: boolean } {
  if (doneNow > doneBefore) return { attempt: 1, giveUp: false };
  const nextAttempt = attempt + 1;
  return { attempt: nextAttempt, giveUp: nextAttempt > MAX_RENDER_ATTEMPTS };
}

/** Input của `shouldDeferLifeClaim`. */
export type LifeClaimCheck = { life: boolean; startedAt: number; now: number };

/**
 * Có nên hoãn claim video này không: chuyện đời mà ngân sách tiến trình đã cạn thì để video giữ `queued` — claim rồi
 * mới dừng sẽ chạy lại TTS/đạo diễn vô ích và bị tính "không tiến bộ". Kênh khác có ngân sách riêng nên không hoãn.
 */
export function shouldDeferLifeClaim({ life, startedAt, now }: LifeClaimCheck): boolean {
  return life && lifeBudgetExceeded(startedAt, now);
}

/** Số lượt và số cảnh đã dựng xong lưu trên `videos.meta` sau lượt dừng vì ngân sách (`renderAttempt`/`renderDoneScenes`). */
export type LifeRenderState = { attempt: number; doneBefore: number };

/** Giá trị `meta.renderPauseKind` đánh dấu video đang chờ lượt kế do hết ngân sách (chỉ lúc đó bộ đếm lượt mới có nghĩa). */
const BUDGET_PAUSE_KIND = "budget";

/**
 * Đọc bộ đếm nhiều lượt từ `videos.meta`. Bộ đếm chỉ tính khi video vừa dừng vì ngân sách (`renderPauseKind`);
 * mọi đường vào dựng khác (đã xong rồi QC trả, dựng tay, requeue vì chết, bỏ cuộc rồi dựng lại) không có dấu đó
 * nên về lượt 1, 0 cảnh — không bị đánh `failed` oan vì bộ đếm cũ.
 */
export function lifeRenderStateOf(meta: unknown): LifeRenderState {
  const stored = typeof meta === "object" && meta !== null ? (meta as Record<string, unknown>) : {};
  if (stored.renderPauseKind !== BUDGET_PAUSE_KIND) return { attempt: 1, doneBefore: 0 };
  const attempt = Number(stored.renderAttempt);
  const doneBefore = Number(stored.renderDoneScenes);
  return {
    attempt: Number.isInteger(attempt) && attempt >= 1 ? attempt : 1,
    doneBefore: Number.isInteger(doneBefore) && doneBefore >= 0 ? doneBefore : 0,
  };
}

/** Lượt dừng vì ngân sách: số cảnh đã dựng xong và bộ đếm đọc từ lượt trước. */
export type LifePassInput = { done: number; before: LifeRenderState };

/** Kết luận lượt dừng: có bỏ cuộc không và phần ghi vào `videos.meta` (dấu `budget` chỉ còn khi video còn lượt kế). */
export type LifePassVerdict = { giveUp: boolean; metaPatch: { renderPauseKind: string | null; renderAttempt: number; renderDoneScenes: number } };

/** Chấm lượt vừa dừng (`nextRenderAttempt`); bỏ cuộc thì xoá dấu để dựng lại sau này bắt đầu từ lượt 1. */
export function lifePassVerdict({ done, before }: LifePassInput): LifePassVerdict {
  const { attempt, giveUp } = nextRenderAttempt({ attempt: before.attempt, doneNow: done, doneBefore: before.doneBefore });
  return { giveUp, metaPatch: { renderPauseKind: giveUp ? null : BUDGET_PAUSE_KIND, renderAttempt: attempt, renderDoneScenes: done } };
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

/** Maximum delay accepted by Node timers. */
const MAX_TIMER_DELAY_MS = 2_147_483_647;

/** One dispatch shares the render process budget across all reserved stories. */
export class LifeRewriteDeadline {
  private readonly controller = new AbortController();
  private readonly expiresAt = RENDER_PROCESS_STARTED_AT + LIFE_RENDER_BUDGET_MINUTES * MS_PER_MINUTE;
  private timer?: NodeJS.Timeout;

  constructor() {
    this.schedule();
  }

  /** Cancellation shared with all providers in the dispatch. */
  get signal(): AbortSignal {
    return this.controller.signal;
  }

  /** Also checks wall time if Node has not run the timer callback yet. */
  get expired(): boolean {
    return Date.now() >= this.expiresAt || this.signal.aborted;
  }

  /** Prevent claiming or persisting work after the deadline. */
  assertAvailable(): void {
    if (this.expired) {
      throw new Error("Đã hết ngân sách thời gian viết lại.");
    }
  }

  /** Release the timer once both slots settle. */
  close(): void {
    clearTimeout(this.timer);
  }

  /** Rearm long budgets within the Node timer range. */
  private schedule(): void {
    const remaining = this.expiresAt - Date.now();
    if (remaining <= 0) {
      this.controller.abort(new Error("Đã hết ngân sách thời gian viết lại."));
      return;
    }

    const delay = Math.min(remaining, MAX_TIMER_DELAY_MS);
    this.timer = setTimeout(() => this.schedule(), delay);
    this.timer.unref();
  }
}
