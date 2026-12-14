/**
 * Quy tắc DUY NHẤT để chọn "video kéo kênh lên nhiều nhất" / "yếu nhất" — dùng chung cho trang chủ
 * (src/app/page.tsx) và `/studio/analytics` (trước đó 2 nơi tự định nghĩa riêng, lệch quy tắc: trang chủ
 * loại Short còn trang Phân tích không). Không so Short với video dài (view tự nhiên cao hơn hẳn, so lẫn
 * sai lệch) và "yếu nhất" bỏ qua video đăng chưa đủ `DAYS_BEFORE_COUNTING_AS_WEAK` ngày (mới đăng vài giờ,
 * 0 view, chưa phải "yếu" thật — vẫn tính cho "mạnh nhất", view cao sớm là tín hiệu TỐT).
 */
export const MS_PER_HOUR = 3_600_000;
export const HOURS_PER_DAY = 24;
export const MS_PER_DAY = HOURS_PER_DAY * MS_PER_HOUR;
/** Số ngày tối thiểu từ lúc đăng trước khi video được xét "yếu nhất". */
export const DAYS_BEFORE_COUNTING_AS_WEAK = 7;
export const MIN_AGE_FOR_WORST_MS = DAYS_BEFORE_COUNTING_AS_WEAK * MS_PER_DAY;

export type HighlightCandidate = { views: number; isShort: boolean; publishAt: string | null };

/** Video dài có nhiều view nhất — không loại theo tuổi (view cao dù mới đăng vẫn là tín hiệu TỐT). */
export function pickBestVideo<T extends HighlightCandidate>(rows: T[]): T | null {
  const longForm = rows.filter((row) => !row.isShort);
  return longForm.length ? longForm.reduce((a, b) => (b.views > a.views ? b : a)) : null;
}

/** Video dài ít view nhất TRONG SỐ các video đã đăng đủ lâu để view đã ổn định. */
export function pickWorstVideo<T extends HighlightCandidate>(rows: T[], now: number): T | null {
  const candidates = rows.filter((row) => !row.isShort && row.publishAt && now - new Date(row.publishAt).getTime() >= MIN_AGE_FOR_WORST_MS);
  return candidates.length ? candidates.reduce((a, b) => (b.views < a.views ? b : a)) : null;
}
