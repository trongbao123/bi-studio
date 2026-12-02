// Research (spec §9, §12 phần "Theo dõi đối thủ"): các hàm THUẦN để phát hiện video đối thủ "outlier" và tính
// trung vị view của một kênh. File không I/O (không DB/AI/fetch) — `pipeline/crew/research-job.ts` gọi YouTube
// Data API + Grok, rồi dùng các hàm này để quyết định có đề xuất đề tài hay không.

/** Một video đối thủ kèm trung vị view của CHÍNH kênh nó thuộc về (không trộn trung vị giữa các kênh). */
export type CompetitorVideoSample = { views: number; publishedAt: Date; channelMedian: number };

/** Vượt trung vị kênh ≥ ngần này lần mới coi là "outlier" (spec §9: "vượt trung bình kênh đó ≥ X lần"). */
const DEFAULT_OUTLIER_FACTOR = 3;

/**
 * Các video trong `videos` có view vượt trung vị kênh của chính nó ít nhất `factor` lần — "outlier" theo spec §9.
 * Trung vị bằng 0 (kênh chưa có dữ liệu) không bao giờ được tính outlier, tránh chia 0 ra kết quả vô nghĩa.
 */
export function outliers<T extends CompetitorVideoSample>(videos: T[], factor: number = DEFAULT_OUTLIER_FACTOR): T[] {
  return videos.filter((video) => video.channelMedian > 0 && video.views >= video.channelMedian * factor);
}

/** Trung vị view của một kênh, từ danh sách view các video gần nhất đã lấy về. Rỗng → 0 (không có dữ liệu). */
export function medianViews(views: number[]): number {
  if (views.length === 0) return 0;
  const sorted = [...views].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}
