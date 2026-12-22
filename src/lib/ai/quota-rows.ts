/** Hạn mức còn lại của từng nguồn AI — chỉ nguồn đo được mới có phần trăm, còn lại null kèm giải thích. */
import type { KaggleQuota } from "@/lib/kaggle-quota";
import { AiSourceId } from "./enums/AiSourceId.enum";
import type { PlanLimits, PlanSnapshot, PlanWindow } from "./plan-limits";

/** Một dòng hạn mức. */
export type QuotaRow = {
  /** Nguồn AI. */
  source: AiSourceId;
  /** Phần trăm đã dùng (0–100); null khi không đo được. */
  usedPercent: number | null;
  /** Giải thích một dòng: khung giới hạn, giờ mở lại hoặc lý do không đo được. */
  note: string;
};

/** Dữ liệu đo được để dựng bảng hạn mức. */
export type QuotaInput = {
  /** Snapshot hạn mức gói Claude/Codex. */
  plan: PlanLimits;
  /** Giờ GPU Kaggle tuần này; null khi không đọc được. */
  kaggle: KaggleQuota | null;
};

/** Múi giờ hiển thị giờ mở lại. */
const VN_TIME_ZONE = "Asia/Ho_Chi_Minh";

/** Locale hiển thị số và giờ. */
const VI_LOCALE = "vi-VN";

/** Kiểu hiển thị giờ và phút hai chữ số. */
const TWO_DIGIT = "2-digit";

/** Hệ số đổi tỉ lệ sang phần trăm. */
const PERCENT_SCALE = 100;

/** Giây trong một giờ. */
const SECONDS_PER_HOUR = 3600;

/** Giải thích cho nguồn không có cách đọc hạn mức. */
const UNMEASURED_NOTES: Partial<Record<AiSourceId, string>> = {
  [AiSourceId.GeminiWeb]: "Không có số hạn mức công bố",
  [AiSourceId.ChatGptWeb]: "Chưa đo được hạn mức",
  [AiSourceId.Antigravity]: "Chưa đo được hạn mức",
};

/** Giải thích khi chưa có snapshot gói. */
const NO_SNAPSHOT_NOTE = "Chưa có số đo hạn mức gói";

/** Số giờ định dạng kiểu Việt, tối đa một chữ số thập phân. */
const HOURS_FORMAT = new Intl.NumberFormat(VI_LOCALE, { maximumFractionDigits: 1 });

/**
 * Giờ:phút theo giờ Việt Nam.
 * @param iso - thời điểm ISO
 * @returns chuỗi dạng "14:20"
 */
function vnClock(iso: string): string {
  return new Date(iso).toLocaleTimeString(VI_LOCALE, { timeZone: VN_TIME_ZONE, hour: TWO_DIGIT, minute: TWO_DIGIT, hour12: false });
}

/**
 * Cửa sổ giới hạn đầy nhất của một gói.
 * @param snapshot - snapshot gói, có thể thiếu
 * @returns cửa sổ đầy nhất, hoặc null khi không có
 */
function fullestWindow(snapshot: PlanSnapshot | undefined): PlanWindow | null {
  if (!snapshot || snapshot.windows.length === 0) return null;

  return snapshot.windows.reduce((fullest, window) => (window.percent > fullest.percent ? window : fullest));
}

/**
 * Dòng hạn mức của nguồn có snapshot gói.
 * @param source - nguồn AI
 * @param snapshot - snapshot gói
 * @returns dòng hạn mức; null phần trăm khi chưa có snapshot
 */
function planRow(source: AiSourceId, snapshot: PlanSnapshot | undefined): QuotaRow {
  const window = fullestWindow(snapshot);
  if (!window) return { source, usedPercent: null, note: NO_SNAPSHOT_NOTE };

  const reopen = window.resetsAt ? ` · mở lại ${vnClock(window.resetsAt)}` : "";

  return { source, usedPercent: Math.round(window.percent), note: `${window.label}${reopen}` };
}

/**
 * Dòng hạn mức giờ GPU Kaggle.
 * @param kaggle - giờ GPU tuần này
 * @returns dòng hạn mức; null phần trăm khi không đọc được
 */
function gpuRow(kaggle: KaggleQuota | null): QuotaRow {
  if (!kaggle || kaggle.totalSeconds <= 0) return { source: AiSourceId.Gpu, usedPercent: null, note: "Chưa đọc được giờ GPU" };

  const usedHours = kaggle.usedSeconds / SECONDS_PER_HOUR;
  const totalHours = kaggle.totalSeconds / SECONDS_PER_HOUR;
  const used = HOURS_FORMAT.format(usedHours);
  const total = HOURS_FORMAT.format(totalHours);
  const usedRatio = kaggle.usedSeconds / kaggle.totalSeconds;
  const usedPercent = Math.round(usedRatio * PERCENT_SCALE);

  return { source: AiSourceId.Gpu, usedPercent, note: `${used} / ${total} giờ tuần này` };
}

/**
 * Dựng bảng hạn mức theo thứ tự hiển thị; nguồn không đo được có `usedPercent` null.
 * @param measured - snapshot gói và giờ GPU
 * @returns sáu dòng hạn mức
 */
export function buildQuotaRows(measured: QuotaInput): QuotaRow[] {
  const unmeasured = (source: AiSourceId): QuotaRow => ({ source, usedPercent: null, note: UNMEASURED_NOTES[source] ?? NO_SNAPSHOT_NOTE });

  return [
    unmeasured(AiSourceId.GeminiWeb),
    unmeasured(AiSourceId.ChatGptWeb),
    planRow(AiSourceId.Codex, measured.plan.codex),
    planRow(AiSourceId.Claude, measured.plan.claude),
    unmeasured(AiSourceId.Antigravity),
    gpuRow(measured.kaggle),
  ];
}
