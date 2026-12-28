import { ChannelTone } from "../enums/ChannelTone.enum";
import type { ChannelBrand } from "../interfaces/channel-brand.interface";

/** Logo "tất cả kênh". */
export const ALL_CHANNELS_BRAND: ChannelBrand = { mark: "BI", tone: ChannelTone.Brand };

/** Ký hiệu và màu theo khoá kênh. */
export const CHANNEL_BRANDS: Record<string, ChannelBrand> = {
  "chuyen-doi": { mark: "CĐ", tone: ChannelTone.A },
  "lich-su": { mark: "SK", tone: ChannelTone.B },
  "bong-da": { mark: "BĐ", tone: ChannelTone.Brand },
  "trinh-tham": { mark: "TT", tone: ChannelTone.Brand },
};

/** Tên ngắn của kênh cho màn hẹp, để nút lọc không bị cắt. */
export const CHANNEL_SHORT_NAMES: Record<string, string> = { "chuyen-doi": "Chuyện Đời", "lich-su": "Sử Ký", "bong-da": "Bóng Đá", "trinh-tham": "Trinh Thám" };

/** Chữ lựa chọn "tất cả kênh". */
export const ALL_CHANNELS_LABEL = "Tất cả kênh";

/** Dòng phụ khi đang xem tất cả kênh. */
export const ALL_CHANNELS_HINT = "Các kênh chủ lực";

/** Dòng phụ khi đang lọc một kênh. */
export const FILTERED_CHANNEL_HINT = "Đang lọc theo kênh";

/** Khoá gửi cho cookie kênh khi chọn tất cả kênh. */
export const ALL_CHANNELS_VALUE = "all";

/** Chữ máy rảnh. */
export const MACHINE_IDLE_TEXT = "Máy đang rảnh";

/** Chữ máy chỉ có hàng chờ, chưa dựng. */
export const MACHINE_WAITING_TEXT = "Máy đang chờ dựng";

/** Đường dẫn trang theo dõi máy dựng. */
export const MACHINE_HREF = "/studio/monitor";

/** Tên chủ kênh ở chân menu. */
export const OWNER_LABEL = "Chủ kênh";

/** Tên ứng dụng ở chân menu. */
export const APP_LABEL = "Bi-Studio";

/** Chữ hiện trên nút tìm nhanh. */
export const FIND_LABEL = "Tìm nhanh…";

/** Phím tắt mở tìm nhanh. */
export const FIND_SHORTCUT = "Ctrl K";

/** Cỡ biểu tượng nhỏ trong menu trái. */
export const SIDE_ICON_SIZE = 16;

/** Cỡ logo ở đầu menu trái. */
export const SIDE_BRAND_SIZE = 28;

/** Thang phần trăm của thanh tiến độ. */
export const PROGRESS_FULL = 100;

/** Dấu nối các phần trong tooltip. */
export const TOOLTIP_SEPARATOR = " · ";

/** Cỡ biểu tượng ô vuông trong menu thu gọn. */
export const SIDE_CELL_ICON_SIZE = 18;
