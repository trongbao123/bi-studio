import { sql } from "drizzle-orm";
import { db } from "@/db";
import { videos } from "@/db/schema";

/** Mã thoát khi có video hiện được khung hình thật (reach đạt). */
const EXIT_REACHED = 0;

/** Mã thoát khi không video nào hiện được khung hình thật (reach trượt). */
const EXIT_EMPTY = 1;

/** Điều kiện y hệt `buildTimelineModel`: `meta.storyboard.sourceAssetId` bằng asset `long.mp4` hiện tại. */
const hasCurrentStoryboard = sql`(${videos.meta}->'storyboard'->>'sourceAssetId') = (${videos.assets}->>'long.mp4')`;

/** Số video có `long.mp4` (đủ điều kiện có dải khung hình). */
const [{ withLong }] = await db().select({ withLong: sql<number>`count(*)::int` }).from(videos).where(sql`${videos.assets} ? 'long.mp4'`);

/** Số video mà trang mới hiện khung hình thật (chỉ SELECT). */
const [{ withFrames }] = await db().select({ withFrames: sql<number>`count(*)::int` }).from(videos).where(hasCurrentStoryboard);

/** Mã thoát theo kết quả đếm. */
const exitCode = withFrames > 0 ? EXIT_REACHED : EXIT_EMPTY;

console.log(`REACH_COUNT=${withFrames} TOTAL=${withLong} SOURCE=prod-ro`);
process.exit(exitCode);
