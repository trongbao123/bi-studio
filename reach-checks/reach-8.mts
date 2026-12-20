import { sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { WEB_ARTIST_ITEM_PREFIX } from "@/lib/web-artist/constants/web-artist.constant";
import { webArtProgress } from "@/lib/web-artist/queue";

/** Mã thoát khi video có hàng vẽ và tiến độ UI khớp số hàng (reach đạt). */
const EXIT_REACHED = 0;

/** Mã thoát khi video không có hàng vẽ hoặc UI lệch số hàng (reach trượt). */
const EXIT_EMPTY = 1;

/** Video đo theo khai báo REACH-8 trong spec. */
const VIDEO_ID = 10100;

/** Số hàng vẽ `web_artist:<video>:*` đọc thẳng từ `app_settings` (chỉ SELECT). */
const [{ rowCount }] = await db().select({ rowCount: sql<number>`count(*)::int` }).from(appSettings)
  .where(sql`starts_with(${appSettings.key}, ${`${WEB_ARTIST_ITEM_PREFIX}${VIDEO_ID}:`})`);

/** Tiến độ như UI Hôm nay và /videos/[id] đọc (cùng hàm webArtProgress). */
const progress = (await webArtProgress([VIDEO_ID])).get(VIDEO_ID) ?? null;

/** Tổng N mà UI hiện trong "Chờ vẽ ảnh x/N"; 0 khi video không có hàng vẽ (UI không hiện dòng). */
const uiTotal = progress?.total ?? 0;

/** Hàng vẽ có và UI hiện đúng số đó. */
const isReached = rowCount > 0 && uiTotal === rowCount;

/** Mã thoát theo kết quả đếm. */
const exitCode = isReached ? EXIT_REACHED : EXIT_EMPTY;

console.log(`REACH_COUNT=${uiTotal} TOTAL=${rowCount} SOURCE=prod-ro`);
process.exit(exitCode);
