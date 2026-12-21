import { syncEarlyViews } from "@/lib/video-insights-snapshot";

/** Số video đọc tối đa trong lượt nạp bù. */
const BACKFILL_LIMIT = 30;

/** Chỉ nạp video đăng trong chừng này ngày gần nhất. */
const BACKFILL_MAX_AGE_DAYS = 28;

/** Hạn chót của lượt nạp bù, tính từ lúc chạy. */
const BACKFILL_DEADLINE_MS = 240_000;

/**
 * Nạp bù một lần lượt xem 2 ngày đầu cho video dài cũ ≤28 ngày, giới hạn 30 lượt gọi Analytics (chạy tay: `npx tsx scripts/backfill-early-views.mts`).
 */
async function main(): Promise<void> {
  const log = await syncEarlyViews(Date.now() + BACKFILL_DEADLINE_MS, { perRun: BACKFILL_LIMIT, maxAgeDays: BACKFILL_MAX_AGE_DAYS });

  console.log(log);
  process.exit(0);
}

void main();
