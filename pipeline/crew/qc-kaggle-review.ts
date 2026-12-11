// Chấm cả lô cửa sổ QC bằng engine Kaggle (một kernel/video) và gắn cache theo cửa sổ. Không rơi sang Gemini:
// Kaggle không chạy được → mọi cửa sổ "skipped" với lý do hạ tầng (aiUnavailable "kaggle", video vào Chờ duyệt).
import type { QcWindow } from "@/lib/ai/gemini-video";
import { worthCaching } from "@/lib/crew/qc-cache";
import type { QcWindowVerdict } from "@/lib/crew/qc-types";
import { QC_ENGINE_NAME, QC_KAGGLE_VERSION } from "../qc-kaggle-output";
import { KAGGLE_FAILURE_REASONS, KAGGLE_STAGE } from "./qc-infra-failure";
import { QcKaggleError, qcEngine, reviewWindowsOnKaggle } from "../qc-kaggle";
import { cachedReviewer, type QcVerdictCache } from "./qc-cache-store";
import type { RunQcAndReviseDeps } from "./revision";
import type { Cue } from "../text";

export type WindowFailure = QcWindow & { reason: string };

/** Kết quả chấm lô: cùng hình với `reviewAllWindows` (revision.ts) để `qcRound` dùng chung đường tính điểm. */
export type WindowReviews = { reviewedWindows: QcWindow[]; verdicts: (QcWindowVerdict | "skipped")[]; failures: WindowFailure[] };

export type ReviewBatchInput = { windows: QcWindow[]; file: string; context: string; cues: Cue[] };
export type ReviewBatchFn = (input: ReviewBatchInput) => Promise<WindowReviews>;

const kaggleReason = (cause: string) => `${KAGGLE_STAGE} · ${cause}`;

/** Lỗi Kaggle → lý do hạ tầng; lỗi khác (ffmpeg tạo proxy, bug) giữ nguyên nhóm "chưa nhận diện" nên video bị giữ lại để xem, không cho qua. */
function failureReason(error: unknown): string {
  if (error instanceof QcKaggleError) return kaggleReason(KAGGLE_FAILURE_REASONS[error.kind]);
  return `FFmpeg tạo proxy · ${error instanceof Error ? error.message.slice(0, 120) : "chưa nhận diện được nguyên nhân"}`;
}

/** Engine Kaggle: một kernel cho cả lô; cửa sổ kernel không trả (hoặc cả lô lỗi) là "skipped". */
export const kaggleBatchReviewer: ReviewBatchFn = async (input) => {
  let verdicts: Map<QcWindow, QcWindowVerdict>;
  let reason = kaggleReason(KAGGLE_FAILURE_REASONS.kernelFailed);
  try {
    verdicts = await reviewWindowsOnKaggle(input);
  } catch (error) {
    reason = failureReason(error);
    console.warn(`QC Kaggle không chấm được: ${reason}`);
    verdicts = new Map();
  }
  return {
    reviewedWindows: input.windows,
    verdicts: input.windows.map((window) => verdicts.get(window) ?? "skipped"),
    failures: input.windows.filter((window) => !verdicts.has(window)).map((window) => ({ ...window, reason })),
  };
};

/** Khoá cache của cửa sổ đã chấm bằng engine Kaggle: khoá cửa sổ chung + tên engine + phiên bản kernel (đổi model/prompt thì chấm lại). */
export const kaggleCacheKey = (windowKey: string) => `${windowKey}/${QC_ENGINE_NAME}-v${QC_KAGGLE_VERSION}`;

/**
 * Bọc `batch`: cửa sổ đã có kết quả cùng khoá thì dùng lại, chỉ đẩy các cửa sổ còn thiếu lên Kaggle (cả lô đã cache → không mở kernel).
 * Kết quả mới đáng lưu (`worthCaching`) được ghi lại; cửa sổ lỗi/skipped không bao giờ được lưu.
 */
export function cachedBatchReviewer(batch: ReviewBatchFn, store: QcVerdictCache, keyOf: (window: QcWindow, context: string) => string | Promise<string>): ReviewBatchFn {
  return async (input) => {
    const keys = await Promise.all(input.windows.map(async (window) => kaggleCacheKey(await keyOf(window, input.context))));
    const hits = await Promise.all(keys.map((key) => store.get(key).catch(() => undefined)));
    const missing = input.windows.filter((_, index) => !hits[index]);
    hits.forEach((hit, index) => hit && console.log(`QC ${input.windows[index].from}–${input.windows[index].to}s: dùng kết quả đã chấm (cửa sổ không đổi)`));
    const fresh = missing.length ? await batch({ ...input, windows: missing }) : { reviewedWindows: [], verdicts: [], failures: [] };
    const freshVerdict = new Map(fresh.reviewedWindows.map((window, index) => [window, fresh.verdicts[index]] as const));
    await Promise.all(input.windows.map(async (window, index) => {
      const verdict = freshVerdict.get(window);
      if (verdict && verdict !== "skipped" && worthCaching(verdict)) await store.put(keys[index], verdict).catch(() => {});
    }));
    return {
      reviewedWindows: input.windows,
      verdicts: input.windows.map((window, index) => hits[index] ?? freshVerdict.get(window) ?? "skipped"),
      failures: fresh.failures,
    };
  };
}

/** `QC_ENGINE=kaggle` → chấm cả lô cửa sổ bằng một kernel Kaggle (không Gemini); bản tiêm `reviewWindow`/`reviewBatch` riêng (test) không bị engine ghi đè. */
export function kaggleEngineDeps(injected: Partial<RunQcAndReviseDeps> | undefined): Partial<RunQcAndReviseDeps> {
  if (qcEngine() !== "kaggle" || injected?.reviewWindow || injected?.reviewBatch) return {};
  return { reviewBatch: kaggleBatchReviewer };
}

/** Gắn cache cửa sổ vào đường chấm đang dùng: từng cửa sổ (`reviewWindow`) và, nếu có, cả lô (`reviewBatch`). */
export function withVerdictCache(deps: RunQcAndReviseDeps, store: QcVerdictCache, keyOf: (window: QcWindow, context: string) => string | Promise<string>): RunQcAndReviseDeps {
  return {
    ...deps,
    reviewWindow: cachedReviewer(deps.reviewWindow, store, keyOf),
    ...(deps.reviewBatch && { reviewBatch: cachedBatchReviewer(deps.reviewBatch, store, keyOf) }),
  };
}
