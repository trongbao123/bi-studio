import { OpeningStyle } from "./enums/OpeningStyle.enum";
import { RivalNarration } from "./enums/RivalNarration.enum";

/** Phần số liệu một video cần cho thống kê tổng. */
export interface RivalSummaryVideo {
  /** Thời lượng (phút). */
  minutes: number;
  /** Ngôi kể chủ đạo. */
  narration: RivalNarration;
  /** Kiểu mở; null khi không khớp. */
  openingStyle: OpeningStyle | null;
}

/** Thống kê tổng của một lượt gom. */
export interface RivalSummary {
  /** Số video. */
  count: number;
  /** Tỉ lệ ngôi ba, 0..1. */
  thirdPersonRatio: number;
  /** Độ dài trung vị (phút). */
  medianMinutes: number;
  /** Kiểu mở xuất hiện nhiều nhất; null khi không video nào khớp. */
  commonOpening: OpeningStyle | null;
}

/** Trung vị của danh sách số không rỗng. */
function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[middle];
  }

  return (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Kiểu mở nhiều nhất; null khi không video nào khớp kiểu nào. */
function mostCommonOpening(videos: readonly RivalSummaryVideo[]): OpeningStyle | null {
  const counts = new Map<OpeningStyle, number>();
  for (const video of videos) {
    if (video.openingStyle) {
      counts.set(video.openingStyle, (counts.get(video.openingStyle) ?? 0) + 1);
    }
  }
  const [top] = [...counts.entries()].sort((left, right) => right[1] - left[1]);

  return top ? top[0] : null;
}

/** Tỉ lệ ngôi ba, độ dài trung vị và kiểu mở phổ biến; danh sách rỗng trả số 0. */
export function summarizeRivals(videos: readonly RivalSummaryVideo[]): RivalSummary {
  if (!videos.length) {
    return { count: 0, thirdPersonRatio: 0, medianMinutes: 0, commonOpening: null };
  }

  const third = videos.filter(video => video.narration === RivalNarration.THIRD).length;
  const minutes = videos.map(video => video.minutes);

  return { count: videos.length, thirdPersonRatio: third / videos.length, medianMinutes: median(minutes), commonOpening: mostCommonOpening(videos) };
}
