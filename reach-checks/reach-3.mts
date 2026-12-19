import { loadChannelPage } from "@/app/studio/analytics/channel-page-data";
import { filterVideoGroups } from "@/app/studio/analytics/channel-page-view";

/** Mã thoát khi có bản đăng có lượt xem (reach đạt). */
const EXIT_REACHED = 0;

/** Mã thoát khi không bản đăng nào có lượt xem (reach trượt). */
const EXIT_EMPTY = 1;

/** Dữ liệu trang Kênh đọc bằng loader thật (chỉ đọc). */
const model = await loadChannelPage();

/** Các nhóm video của loader; rỗng khi loader lỗi. */
const allGroups = model?.groups ?? [];

/** Các nhóm đúng như bảng mặc định hiện: mọi kênh, Short ẩn (cùng hàm lọc của bảng video). */
const shown = filterVideoGroups({ groups: allGroups, channel: null, withShorts: false });

/** Mọi dòng video bảng mặc định hiện; rỗng khi loader lỗi. */
const rows = shown.groups.flatMap((group) => group.rows);

/** Số dòng đang hiện đã có lượt xem. */
const withViews = rows.filter((row) => row.views !== null).length;

/** Mã thoát theo kết quả đếm. */
const exitCode = withViews > 0 ? EXIT_REACHED : EXIT_EMPTY;

console.log(`REACH_COUNT=${withViews} TOTAL=${rows.length} SOURCE=prod-ro`);
process.exit(exitCode);
