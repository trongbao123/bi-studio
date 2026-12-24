import type { VideoCard } from "@/lib/studio";
import { HubGroup } from "../enums/HubGroup.enum";
import { HubKind } from "../enums/HubKind.enum";
import { HubTab } from "../enums/HubTab.enum";
import { HubTone } from "../enums/HubTone.enum";

/** Số dòng một trang trong các tab trạng thái. */
export const HUB_PAGE_SIZE = 20;

/** Số video đã đăng hiện ở tab Cần làm. */
export const TODO_PUBLISHED_LIMIT = 5;

/** Số thẻ tối đa một cột ở dạng cột. */
export const BOARD_COLUMN_SIZE = 12;

/** Trần số video đọc một lần để đếm, gập và phân trang. */
export const HUB_ROW_LIMIT = 2000;

/** Số ngày của lịch đăng. */
export const CALENDAR_DAYS = 7;

/** Số ngày lịch còn thấy trên màn hẹp hơn 1700px. */
export const CALENDAR_NARROW_DAYS = 5;

/** Nhãn từng tab, theo thứ tự hiện. */
export const HUB_TABS: readonly { id: HubTab; label: string }[] = [
  { id: HubTab.Todo, label: "Cần làm" },
  { id: HubTab.Review, label: "Chờ xem" },
  { id: HubTab.Running, label: "Đang dựng" },
  { id: HubTab.Ready, label: "Chờ đăng" },
  { id: HubTab.Published, label: "Đã đăng" },
  { id: HubTab.Failed, label: "Lỗi" },
  { id: HubTab.All, label: "Tất cả" },
];

/** Tab đứng ngoài hàng tab trên điện thoại, mở qua nút Thêm. */
export const OVERFLOW_TABS: readonly HubTab[] = [HubTab.Running, HubTab.Ready, HubTab.Failed, HubTab.All];

/** Nhãn bộ lọc loại video. */
export const HUB_KINDS: readonly { id: HubKind; label: string }[] = [
  { id: HubKind.All, label: "Mọi loại" },
  { id: HubKind.Episode, label: "Tập" },
  { id: HubKind.Short, label: "Short" },
  { id: HubKind.Internal, label: "Chương nội bộ" },
];

/** Khối hiện trong từng tab, theo thứ tự. */
export const TAB_GROUPS: Record<HubTab, readonly HubGroup[]> = {
  [HubTab.Todo]: [HubGroup.Waiting, HubGroup.Running, HubGroup.Ready, HubGroup.Published],
  [HubTab.Review]: [HubGroup.Waiting],
  [HubTab.Running]: [HubGroup.Running],
  [HubTab.Ready]: [HubGroup.Ready],
  [HubTab.Published]: [HubGroup.Published],
  [HubTab.Failed]: [HubGroup.Failed],
  [HubTab.All]: [HubGroup.Waiting, HubGroup.Running, HubGroup.Ready, HubGroup.Published, HubGroup.Failed],
};

/** Tiêu đề khối. */
export const GROUP_TITLES: Record<HubGroup, string> = {
  [HubGroup.Waiting]: "Chờ bạn",
  [HubGroup.Running]: "Máy đang dựng",
  [HubGroup.Ready]: "Chờ đăng",
  [HubGroup.Published]: "Đã đăng",
  [HubGroup.Failed]: "Lỗi",
};

/** Tab mở riêng một khối. */
export const GROUP_TABS: Record<HubGroup, HubTab> = {
  [HubGroup.Waiting]: HubTab.Review,
  [HubGroup.Running]: HubTab.Running,
  [HubGroup.Ready]: HubTab.Ready,
  [HubGroup.Published]: HubTab.Published,
  [HubGroup.Failed]: HubTab.Failed,
};

/** Cột của dạng cột, theo thứ tự luồng việc. */
export const BOARD_COLUMNS: readonly { group: HubGroup; label: string }[] = [
  { group: HubGroup.Running, label: "Đang làm" },
  { group: HubGroup.Waiting, label: "Chờ xem" },
  { group: HubGroup.Failed, label: "Lỗi" },
  { group: HubGroup.Ready, label: "Chờ đăng" },
  { group: HubGroup.Published, label: "Đã đăng" },
];

/** Nhãn trạng thái ở khung chi tiết. */
export const STATUS_LABELS: Record<VideoCard["status"], { label: string; tone: HubTone }> = {
  queued: { label: "Chờ dựng", tone: HubTone.Run },
  rendering: { label: "Đang dựng", tone: HubTone.Run },
  awaiting_approval: { label: "Chờ bạn xem và đăng", tone: HubTone.Accent },
  held: { label: "Đang giữ lại", tone: HubTone.Accent },
  ready: { label: "Chờ đăng", tone: HubTone.Accent },
  published: { label: "Đã đăng", tone: HubTone.Ok },
  failed: { label: "Lỗi dựng", tone: HubTone.Bad },
};
