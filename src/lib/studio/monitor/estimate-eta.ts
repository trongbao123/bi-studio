import { ETA_MIN_RATIO, MS_PER_MINUTE } from "./constants/monitor.constant";

/** Số đếm của một bước đang chạy. */
export interface StepCount {
  /** Đã xong. */
  done: number;
  /** Tổng. */
  total: number;
}

/** Đầu vào ước lượng theo tốc độ trung bình của bước. */
export interface StepEtaInput {
  count: StepCount | null;
  /** Lúc bước bắt đầu. */
  startedAt: string | undefined;
  /** Bây giờ. */
  now: Date;
}

/**
 * Phút còn lại của riêng bước, suy từ số đã xong và thời gian đã chạy.
 * @param input - số đếm và mốc bắt đầu
 * @returns số phút, null khi chưa đủ dữ liệu để đoán
 */
export function estimateStepEta({ count, startedAt, now }: StepEtaInput): number | null {
  const startedMs = Date.parse(startedAt ?? "");
  if (!count || Number.isNaN(startedMs)) {
    return null;
  }

  const { done, total } = count;
  const isTooEarly = done < total * ETA_MIN_RATIO;
  const isFinished = done >= total;
  if (isTooEarly || isFinished) {
    return null;
  }

  const elapsedMinutes = (now.getTime() - startedMs) / MS_PER_MINUTE;

  const minutesPerItem = elapsedMinutes / done;
  const remainingMinutes = minutesPerItem * (total - done);

  return Math.round(remainingMinutes);
}

/**
 * Phút còn lại của việc vẽ trên web, theo nhịp giữa các ảnh đã xong. Lấy trung vị để một quãng tắt Chrome không kéo lệch.
 * @param pace - mốc xong từng ảnh và số ảnh còn lại
 * @returns số phút, null khi chưa có hai ảnh để đo
 */
export function estimatePaceEta({ doneAt, remaining }: { doneAt: Date[]; remaining: number }): number | null {
  const times = doneAt.map((moment) => moment.getTime()).sort((left, right) => left - right);
  const gaps = times.slice(1).map((time, index) => time - times[index]).sort((left, right) => left - right);
  const hasPace = gaps.length > 0 && remaining > 0;
  if (!hasPace) {
    return null;
  }

  const typicalGapMs = gaps[Math.floor(gaps.length / 2)];
  const remainingMs = typicalGapMs * remaining;

  return Math.round(remainingMs / MS_PER_MINUTE);
}
