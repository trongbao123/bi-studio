import { count } from "drizzle-orm";
import { db } from "@/db";
import { chapters } from "@/db/schema";
import { ACTIVE_CHANNELS, loadStoryBoard } from "@/lib/story-flow/board";

/** Mã thoát khi có chương thật trên bảng (reach đạt). */
const EXIT_REACHED = 0;

/** Mã thoát khi bảng rỗng trên dữ liệu thật (reach trượt). */
const EXIT_EMPTY = 1;

/** Tổng số chương mọi kênh trên DB. */
const [{ total }] = await db().select({ total: count() }).from(chapters);

/** Các hàng bảng Truyện hiện cho chủ kênh (2 kênh đang chạy). */
const rows = await loadStoryBoard({ channel: null, paused: false });

/** Số hàng thuộc đúng kênh đang chạy. */
const onActive = rows.filter((row) => ACTIVE_CHANNELS.includes(row.channel)).length;

/** Mã thoát theo kết quả đếm. */
const exitCode = onActive > 0 ? EXIT_REACHED : EXIT_EMPTY;

console.log(`REACH_COUNT=${onActive} TOTAL=${total} SOURCE=prod-ro`);
process.exit(exitCode);
