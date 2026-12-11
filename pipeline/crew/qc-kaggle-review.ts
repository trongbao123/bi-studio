import type { QcWindow } from "@/lib/ai/gemini-video";
import { worthCaching } from "@/lib/crew/qc-cache";
import type { QcWindowVerdict } from "@/lib/crew/qc-types";
import { cpuReviewSettings, reviewWindowsOnCpu, CPU_FAILURE_REASON } from "../qc-cpu";
import { QC_ENGINE_NAME, QC_KAGGLE_VERSION } from "../qc-kaggle-output";
import { KAGGLE_FAILURE_REASONS, KAGGLE_STAGE } from "./qc-infra-failure";
import { QcKaggleError, qcEngine, reviewWindowsOnKaggle } from "../qc-kaggle";
import { cachedReviewer, type QcVerdictCache } from "./qc-cache-store";
import type { RunQcAndReviseDeps } from "./revision";
import type { Cue } from "../text";

export type WindowFailure = QcWindow & { reason: string };

/** Kết quả chấm lô: cùng hình với `reviewAllWindows` (revision.ts) để `qcRound` dùng chung đường tính điểm. */
export type WindowReviews = { engine?: "kaggle" | "cpu"; reviewedWindows: QcWindow[]; verdicts: (QcWindowVerdict | "skipped")[]; failures: WindowFailure[] };

type WindowCacheKey = (window: QcWindow, context: string) => string | Promise<string>;
type BatchCache = { store: QcVerdictCache; keyOf: WindowCacheKey };
type CacheScope = { engine: "kaggle" | "cpu"; key: (key: string) => string };
export type ReviewBatchInput = { cache?: BatchCache; windows: QcWindow[]; file: string; context: string; cues: Cue[] };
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
    engine: "kaggle", reviewedWindows: input.windows,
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
export function cachedBatchReviewer(batch: ReviewBatchFn, store: QcVerdictCache, keyOf: WindowCacheKey, scope: CacheScope = { engine: "kaggle", key: kaggleCacheKey }): ReviewBatchFn {
  return async (input) => {
    const keys = await Promise.all(input.windows.map(async (window) => scope.key(await keyOf(window, input.context))));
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
      engine: scope.engine, reviewedWindows: input.windows,
      verdicts: input.windows.map((window, index) => hits[index] ?? freshVerdict.get(window) ?? "skipped"),
      failures: fresh.failures,
    };
  };
}

type LocalEngineReviewers = {
  engine: "kaggle" | "cpu";
  kaggle: ReviewBatchFn;
  cpu: ReviewBatchFn;
  frameStep: number;
};

/** CPU chỉ nhận cửa sổ còn thiếu sau khi Kaggle chấm. Mỗi engine tra và ghi cache riêng. */
export function configuredBatchReviewer(reviewers: LocalEngineReviewers): ReviewBatchFn {
  return async input => {
    const { cache } = input;
    const kaggle = cache ? cachedBatchReviewer(reviewers.kaggle, cache.store, cache.keyOf) : reviewers.kaggle;
    const gpu = reviewers.engine === "kaggle" ? await kaggle(input) : undefined;
    const missing = gpu ? input.windows.filter((_, index) => gpu.verdicts[index] === "skipped") : input.windows;
    if (gpu && !missing.length) return gpu;
    const scope = { engine: "cpu" as const, key: (key: string) => `${key}/cpu-qwen3vl2b-v1-step${reviewers.frameStep}` };
    const review = cache ? cachedBatchReviewer(reviewers.cpu, cache.store, cache.keyOf, scope) : reviewers.cpu;
    const cpu = await review({ ...input, windows: missing });
    if (!gpu || missing.length === input.windows.length) return cpu;
    const recovered = new Map(cpu.reviewedWindows.map((window, index) => [window, cpu.verdicts[index]]));
    return {
      engine: "cpu",
      reviewedWindows: input.windows,
      verdicts: input.windows.map((window, index) => recovered.get(window) ?? gpu.verdicts[index]),
      failures: cpu.failures,
    };
  };
}

/** Khởi tạo ngân sách CPU một lần cho các vòng chấm cùng bản dựng. */
export function configuredEngineDeps(injected: Partial<RunQcAndReviseDeps> | undefined): Partial<RunQcAndReviseDeps> {
  const engine = qcEngine();
  if (engine === "default" || injected?.reviewWindow || injected?.reviewBatch) return {};
  const settings = cpuReviewSettings();
  const cpu: ReviewBatchFn = async input => {
    try {
      return await reviewWindowsOnCpu(input, settings);
    } catch (error) {
      console.warn("QC CPU không chấm được", error);
      return { engine: "cpu", reviewedWindows: input.windows, verdicts: input.windows.map(() => "skipped"),
        failures: input.windows.map(window => ({ ...window, reason: CPU_FAILURE_REASON })) };
    }
  };
  return { reviewBatch: configuredBatchReviewer({ engine, kaggle: kaggleBatchReviewer, cpu, frameStep: settings.frameStep }) };
}

/** Gắn cache cửa sổ vào đường chấm đang dùng: từng cửa sổ (`reviewWindow`) và, nếu có, cả lô (`reviewBatch`). */
export function withVerdictCache(deps: RunQcAndReviseDeps, store: QcVerdictCache, keyOf: (window: QcWindow, context: string) => string | Promise<string>): RunQcAndReviseDeps {
  const reviewBatch = deps.reviewBatch;
  return {
    ...deps,
    reviewWindow: cachedReviewer(deps.reviewWindow, store, keyOf),
    ...(reviewBatch && { reviewBatch: (input: ReviewBatchInput) => reviewBatch({ ...input, cache: { store, keyOf } }) }),
  };
}
