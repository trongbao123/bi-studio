import { loadChannelPage } from "@/app/studio/analytics/channel-page-data";

/** Mã thoát khi đủ kênh có số kiếm tiền thật (reach đạt). */
const EXIT_REACHED = 0;

/** Mã thoát khi không kênh nào có số (reach trượt). */
const EXIT_EMPTY = 1;

/** Dữ liệu trang Kênh đọc bằng loader thật (chỉ đọc). */
const model = await loadChannelPage();

/** Thẻ kênh của trang; rỗng khi loader lỗi. */
const cards = model?.cards ?? [];

/** Số thẻ hiện đủ hai thanh: không ở nhánh mất kết nối (`reconnectHref` thay hai thanh bằng hộp kết nối lại) và cả hai số đều có. */
const withSnapshot = cards.filter((card) => card.reconnectHref === null && card.hours !== null && card.subs !== null).length;

/** Mã thoát theo kết quả đếm. */
const exitCode = withSnapshot > 0 ? EXIT_REACHED : EXIT_EMPTY;

console.log(`REACH_COUNT=${withSnapshot} TOTAL=${cards.length} SOURCE=prod-ro`);
process.exit(exitCode);
