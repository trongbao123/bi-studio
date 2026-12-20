import { sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { WEB_ARTIST_ITEM_PREFIX } from "@/lib/web-artist/constants/web-artist.constant";
import { webArtProgressForDisplay } from "@/lib/web-artist/queue";

/** Mã thoát khi UI hiện "Chờ vẽ ảnh" đúng số hàng vẽ của video (reach đạt). */
const EXIT_REACHED = 0;

/** Mã thoát khi video không có hàng vẽ hoặc UI không hiện "Chờ vẽ ảnh" (reach trượt). */
const EXIT_EMPTY = 1;

/** Video đo theo khai báo REACH-8 trong spec. */
const VIDEO_ID = 10100;

/** Số hàng vẽ `web_artist:<video>:*` đọc thẳng từ `app_settings` (chỉ SELECT). */
const [{ rowCount }] = await db().select({ rowCount: sql<number>`count(*)::int` }).from(appSettings)
  .where(sql`starts_with(${appSettings.key}, ${`${WEB_ARTIST_ITEM_PREFIX}${VIDEO_ID}:`})`);

/** Tiến độ như UI Hôm nay và /videos/[id] đọc (cùng hàm webArtProgressForDisplay: chỉ có khi web đứng đầu image_routing). */
const progress = (await webArtProgressForDisplay([VIDEO_ID])).get(VIDEO_ID) ?? null;

/** Tổng N mà UI hiện trong "Chờ vẽ ảnh x/N"; 0 khi video không có hàng vẽ (UI không hiện dòng). */
const uiTotal = progress?.total ?? 0;

/** Số ảnh đã vẽ xong mà UI đếm; UI chỉ hiện "Chờ vẽ ảnh" khi còn ảnh chưa vẽ (flow.ts:244: done < total). */
const uiDone = progress?.done ?? 0;

/** Hàng vẽ có, UI đếm đúng số hàng và còn ảnh chưa vẽ nên đang hiện "Chờ vẽ ảnh". */
const isReached = rowCount > 0 && uiTotal === rowCount && uiDone < uiTotal;

/** Mã thoát theo kết quả đếm. */
const exitCode = isReached ? EXIT_REACHED : EXIT_EMPTY;

console.log(`REACH_COUNT=${uiTotal} TOTAL=${rowCount} SOURCE=prod-ro`);
process.exit(exitCode);
