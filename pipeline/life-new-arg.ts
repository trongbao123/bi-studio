// lifenew[:n] — viết ngay n truyện chuyện đời mới (xem writeFreshLifeStories ở daily.ts).
const MAX_FRESH_STORIES = 5;

/** `lifenew:2` → 2; `lifenew` → 1; ngoài 1–MAX_FRESH_STORIES hoặc không phải số → ném lỗi (mỗi truyện tốn nhiều lượt Opus). */
export function parseLifeNewCount(arg: string): number {
  const raw = arg.split(":")[1] ?? "1";
  const count = /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isInteger(count) || count < 1 || count > MAX_FRESH_STORIES) throw new Error(`Lệnh lifenew sai: "${arg}" (cần lifenew:<1–${MAX_FRESH_STORIES}>).`);
  return count;
}
