import { parseBackfillArgs } from "@/lib/home/backfill-args";
import { syncEarlyViews } from "@/lib/video-insights-snapshot";

/** Số video đọc tối đa trong lượt nạp bù. */
const BACKFILL_LIMIT = 30;

/** Chỉ nạp video đăng trong chừng này ngày gần nhất. */
const BACKFILL_MAX_AGE_DAYS = 28;

/** Hạn chót của lượt nạp bù, tính từ lúc chạy. */
const BACKFILL_DEADLINE_MS = 240_000;

/**
 * Nạp bù một lần lượt xem 2 ngày đầu cho video dài cũ ≤28 ngày, giới hạn 30 lượt gọi Analytics.
 *
 * @remarks CẢNH BÁO: với `--apply` script GHI LÊN PROD (khoá `yt_views_first2d` trong app_settings) và tốn lượt YouTube Analytics.
 * Mặc định là chạy thử (`--dry-run`): chỉ liệt kê video sẽ đọc. Chạy thật: `npx tsx --env-file=.env.local scripts/backfill-early-views.mts --apply`.
 */
async function main(): Promise<void> {
  const { dryRun } = parseBackfillArgs(process.argv.slice(2));
  const options = { perRun: BACKFILL_LIMIT, maxAgeDays: BACKFILL_MAX_AGE_DAYS, dryRun };
  const log = await syncEarlyViews(Date.now() + BACKFILL_DEADLINE_MS, options);

  console.log(log);
  process.exit(0);
}

void main();
