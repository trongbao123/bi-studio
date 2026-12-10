import { qcWindows } from "@/lib/ai/gemini-video";
import type { QcWindow } from "@/lib/ai/gemini-video";

/** Chính sách chọn cửa sổ QC AI cho video dài: chấm đủ `fullSeconds` đầu, phần còn lại lấy `sampleWindows` cửa sổ (cuối + giữa). */
export type QcSamplingPolicy = { fullSeconds: number; sampleWindows: number; windowSeconds: number };

export const DEFAULT_QC_SAMPLING: QcSamplingPolicy = { fullSeconds: 600, sampleWindows: 2, windowSeconds: 600 };

function positiveInt(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

/** Đọc `QC_FULL_SECONDS` / `QC_SAMPLE_WINDOWS`; thiếu hoặc không phải số nguyên dương thì dùng mặc định. */
export function qcSamplingFromEnv(env: Record<string, string | undefined> = process.env): QcSamplingPolicy {
  return {
    ...DEFAULT_QC_SAMPLING,
    fullSeconds: positiveInt(env.QC_FULL_SECONDS, DEFAULT_QC_SAMPLING.fullSeconds),
    sampleWindows: positiveInt(env.QC_SAMPLE_WINDOWS, DEFAULT_QC_SAMPLING.sampleWindows),
  };
}

function contiguousWindows(from: number, to: number, windowSeconds: number): QcWindow[] {
  const windows: QcWindow[] = [];
  for (let start = from; start < to; start += windowSeconds) windows.push({ from: start, to: Math.min(start + windowSeconds, to) });
  return windows;
}

/**
 * Cửa sổ QC AI của một video `seconds` giây — xác định theo độ dài, không ngẫu nhiên (cache cửa sổ trúng giữa các vòng).
 * Phần đầu chấm đủ; phần còn lại dài hơn `sampleWindows` cửa sổ thì chỉ chấm cửa sổ chứa đoạn kết cộng các cửa sổ đặt
 * giữa các khoảng chia đều; ngắn hơn thì chấm hết như cũ (video ngắn/Short không đổi).
 */
export function sampledQcWindows(seconds: number, policy: QcSamplingPolicy = qcSamplingFromEnv()): QcWindow[] {
  const { fullSeconds, sampleWindows, windowSeconds } = policy;
  const head = qcWindows(Math.min(seconds, fullSeconds), windowSeconds);
  const restSeconds = seconds - fullSeconds;
  if (restSeconds <= 0) return head;
  if (restSeconds <= sampleWindows * windowSeconds) return [...head, ...contiguousWindows(fullSeconds, seconds, windowSeconds)];
  const endStart = Math.round(seconds - windowSeconds);
  const middleSlots = sampleWindows - 1;
  const slot = (endStart - fullSeconds) / Math.max(middleSlots, 1);
  const middle = Array.from({ length: middleSlots }, (_, index) => {
    const from = Math.round(fullSeconds + slot * index + (slot - windowSeconds) / 2);
    return { from, to: from + windowSeconds };
  });
  return [...head, ...middle, { from: endStart, to: seconds }];
}

/** Dạng lưu trong `videos.qc.sampledWindows` — Studio biết QC AI đã xem đoạn nào. */
export function windowsAsRanges(windows: QcWindow[]): [number, number][] {
  return windows.map((window) => [window.from, window.to]);
}
