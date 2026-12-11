import { CPU_FAILURE_REASON } from "../qc-cpu";
// Phân loại lý do cửa sổ QC AI bị skip: HẠ TẦNG (hết quota, đăng nhập, mạng…) hay lỗi nội dung/dựng.
// Tách khỏi `revision.ts` — chuỗi `reason` là kết quả `windowFailureReason` ở đó.

/** Giai đoạn "Gemini đọc và chấm video" trong `WindowStageError` (`revision.ts`). */
export const GEMINI_STAGE = "Gemini đọc và chấm video";

/** Giai đoạn "Kaggle VLM chấm video" (engine `QC_ENGINE=kaggle`) trong lý do cửa sổ bị skip. */
export const KAGGLE_STAGE = "Kaggle VLM chấm video";

/** Lý do engine Kaggle không chạy được — mọi lý do đều là hạ tầng (không phải nội dung bản dựng): video vào Chờ duyệt, không `held`. */
export const KAGGLE_FAILURE_REASONS = {
  queueTimeout: "hết hạn chờ GPU Kaggle",
  gpuQuota: "hết quota GPU Kaggle",
  runTimeout: "kernel Kaggle quá hạn chạy",
  kernelFailed: "kernel Kaggle lỗi",
  notConfigured: "chưa cấu hình Kaggle",
} as const;

const KAGGLE_REASON_SET: ReadonlySet<string> = new Set(Object.values(KAGGLE_FAILURE_REASONS));

/** Một cửa sổ QC không chấm được và lý do (đã chuẩn hoá bởi `windowFailureReason`). */
type WindowFailure = { from: number; to: number; reason: string };

/**
 * Lý do cửa sổ QC bị skip thuộc HẠ TẦNG (không phải nội dung bản dựng) — chuỗi do `windowFailureReason` trả ra.
 * Thiếu QC AI vì những lý do này không đủ cơ sở giữ video lại (`held`): video vào Chờ duyệt cho chủ kênh xem.
 * Lỗi định dạng biên bản, proxy/FFmpeg, "chưa nhận diện được" cố ý KHÔNG nằm đây — vẫn giữ lại để xem.
 */
export const QC_DISABLED_REASON = "QC AI đang tắt";

const INFRASTRUCTURE_FAILURE_REASONS: ReadonlySet<string> = new Set([
  QC_DISABLED_REASON,
  CPU_FAILURE_REASON,
  "hết hạn mức QC",
  "chưa có route QC khả dụng",
  "xác thực Gemini thất bại",
  "thiếu hoặc sai cấu hình dự án Google",
  "hết thời gian xử lý",
  "mất kết nối tạm thời",
]);

const STAGE_SEPARATOR = " · ";

/** `reason` dạng "<giai đoạn> · <nguyên nhân>" (`WindowStageError`) hoặc nguyên nhân trần; chỉ lỗi ở giai đoạn Gemini mới là hạ tầng QC AI (lỗi FFmpeg tạo proxy là lỗi dựng, không phải AI hết lượt). */
function isInfrastructureFailure({ reason }: WindowFailure): boolean {
  const separatorAt = reason.indexOf(STAGE_SEPARATOR);
  if (separatorAt === -1) return INFRASTRUCTURE_FAILURE_REASONS.has(reason);
  const stage = reason.slice(0, separatorAt);
  const cause = reason.slice(separatorAt + STAGE_SEPARATOR.length);
  if (stage === KAGGLE_STAGE) return KAGGLE_REASON_SET.has(cause);
  return stage === GEMINI_STAGE && INFRASTRUCTURE_FAILURE_REASONS.has(cause);
}

const QUOTA_REASON = "hết hạn mức QC";

const isKaggleFailure = ({ reason }: WindowFailure) => reason.startsWith(`${KAGGLE_STAGE}${STAGE_SEPARATOR}`);

/** Loại thiếu QC AI do hạ tầng: "kaggle" khi MỌI cửa sổ skip vì engine Kaggle, "quota" khi MỌI cửa sổ skip vì hết hạn mức, "infrastructure" khi lẫn lý do hạ tầng khác, `undefined` nếu không phải thuần hạ tầng. */
export function aiUnavailableKind(failures: WindowFailure[]): "quota" | "kaggle" | "cpu" | "infrastructure" | "disabled" | undefined {
  if (!onlyInfrastructureFailures(failures)) return undefined;
  if (failures.every(({ reason }) => reason === QC_DISABLED_REASON)) return "disabled";
  if (failures.every(({ reason }) => reason === CPU_FAILURE_REASON)) return "cpu";
  if (failures.every(isKaggleFailure)) return "kaggle";
  return failures.every(({ reason }) => reason === QUOTA_REASON || reason.endsWith(`${STAGE_SEPARATOR}${QUOTA_REASON}`)) ? "quota" : "infrastructure";
}

/** Mọi cửa sổ bị skip đều do hạ tầng (và có ít nhất một cửa sổ bị skip). */
export function onlyInfrastructureFailures(failures: WindowFailure[]): boolean {
  return failures.length > 0 && failures.every(isInfrastructureFailure);
}

