/** Một video dài đã đăng của kênh chuyện đời kèm lượt xem thật (snapshot YouTube). */
export type LifeVideoResult = { title: string; views: number; publishedAt: Date };

/** Dưới mức này số liệu quá ít để kết luận hướng nào thắng — không đưa vào prompt. */
export const LIFE_AUDIENCE_MIN_VIDEOS = 3;
/** Video mới đăng chưa đủ thời gian lấy view — bỏ khỏi so sánh để không bị xếp là "thua". */
export const LIFE_AUDIENCE_MIN_AGE_DAYS = 2;
const MS_PER_DAY = 86_400_000;
/** Số truyện nêu ở mỗi nhóm thắng/thua. */
const LIFE_AUDIENCE_GROUP = 3;

/** View mỗi ngày kể từ lúc đăng — so công bằng giữa video cũ và mới. */
function viewsPerDay(video: LifeVideoResult, now: Date) {
  const days = Math.max(1, (now.getTime() - video.publishedAt.getTime()) / MS_PER_DAY);
  return video.views / days;
}

/**
 * Khối "khán giả đã chọn gì" cho prompt nghĩ đề tài: xếp video đã đăng theo view/ngày, nêu nhóm thắng và nhóm thua
 * để AI nghiêng đề tài mới về hướng đã có người xem. Rỗng khi chưa đủ dữ liệu.
 */
export function lifeAudienceBlock(results: readonly LifeVideoResult[], now = new Date()): string {
  const mature = results.filter((v) => now.getTime() - v.publishedAt.getTime() >= LIFE_AUDIENCE_MIN_AGE_DAYS * MS_PER_DAY);
  if (mature.length < LIFE_AUDIENCE_MIN_VIDEOS) return "";
  const ranked = mature.map((v) => ({ ...v, rate: viewsPerDay(v, now) })).sort((a, b) => b.rate - a.rate);
  const line = (v: (typeof ranked)[number]) => `- ${Math.round(v.rate)} view/ngày (${v.views} view) — ${v.title}`;
  const groupSize = Math.min(LIFE_AUDIENCE_GROUP, Math.floor(ranked.length / 2));
  const winners = ranked.slice(0, groupSize);
  const losers = ranked.slice(-groupSize);
  return `SỐ LIỆU THẬT CỦA KÊNH (YouTube, xếp theo view/ngày):
Truyện được xem NHIỀU nhất:
${winners.map(line).join("\n")}
Truyện được xem ÍT nhất:
${losers.map(line).join("\n")}
Cách dùng số liệu: tìm điểm chung của nhóm xem nhiều (vai người kể, kiểu xung đột, mối quan hệ, đồ vật/bí mật, cảnh mà tiêu đề hứa) và điểm chung của nhóm xem ít. Ít nhất MỘT NỬA truyện mới phải đi theo hướng của nhóm xem nhiều (biến thể mới, không chép cốt truyện); không lặp hướng của nhóm xem ít.`;
}
