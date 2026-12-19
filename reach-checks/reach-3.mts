import { loadChannelPage } from "@/app/studio/analytics/channel-page-data";

/** Mã thoát khi có bản đăng có lượt xem (reach đạt). */
const EXIT_REACHED = 0;

/** Mã thoát khi không bản đăng nào có lượt xem (reach trượt). */
const EXIT_EMPTY = 1;

/** Dữ liệu trang Kênh đọc bằng loader thật (chỉ đọc). */
const model = await loadChannelPage();

/** Mọi dòng video của các nhóm kênh; rỗng khi loader lỗi. */
const rows = (model?.groups ?? []).flatMap((group) => group.rows);

/** Số dòng đã có lượt xem. */
const withViews = rows.filter((row) => row.views !== null).length;

/** Mã thoát theo kết quả đếm. */
const exitCode = withViews > 0 ? EXIT_REACHED : EXIT_EMPTY;

console.log(`REACH_COUNT=${withViews} TOTAL=${rows.length} SOURCE=prod-ro`);
process.exit(exitCode);
