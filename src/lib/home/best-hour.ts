import { clockVn } from "@/lib/home-schedule";
import { MIN_HOUR_SLOTS, MIN_VIDEOS_PER_SLOT } from "./constants/home.constant";

/** Lượt xem 2 ngày đầu của một video đã đăng. */
export interface EarlyViewSample {
  /** Giờ đăng. */
  publishedAt: Date;
  /** Lượt xem trong 2 ngày lịch đầu. */
  views: number;
}

/** Khung giờ đăng cho lượt xem sớm cao nhất. */
export interface BestHour {
  /** Giờ:phút theo giờ Việt Nam. */
  time: string;
  /** Số video trong khung. */
  videos: number;
  /** Trung vị lượt xem 2 ngày đầu. */
  medianViews: number;
}

/**
 * Trung vị của dãy số.
 * @param values - dãy số không rỗng
 * @returns trung vị
 */
function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[middle];
  }

  return (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * Gom lượt xem theo khung giờ:phút VN.
 * @param samples - mẫu lượt xem sớm
 * @returns map khung → các lượt xem
 */
function groupBySlot(samples: EarlyViewSample[]): Map<string, number[]> {
  const slots = new Map<string, number[]>();
  for (const sample of samples) {
    const time = clockVn(sample.publishedAt);
    const views = slots.get(time) ?? [];
    views.push(sample.views);
    slots.set(time, views);
  }

  return slots;
}

/**
 * Khung giờ đăng cho trung vị lượt xem 2 ngày đầu cao nhất; cần ≥2 khung, mỗi khung ≥2 video, hòa thì lấy khung sớm hơn.
 * @param samples - lượt xem sớm của các video đã đăng
 * @returns giờ đẹp; null khi chưa đủ dữ liệu
 */
export function bestPublishHour(samples: EarlyViewSample[]): BestHour | null {
  const slots = [...groupBySlot(samples).entries()].filter(([, views]) => views.length >= MIN_VIDEOS_PER_SLOT);
  if (slots.length < MIN_HOUR_SLOTS) {
    return null;
  }

  const ranked = slots.map(([time, views]) => ({ time, videos: views.length, medianViews: medianOf(views) }));
  ranked.sort((left, right) => right.medianViews - left.medianViews || left.time.localeCompare(right.time));

  return ranked[0];
}
