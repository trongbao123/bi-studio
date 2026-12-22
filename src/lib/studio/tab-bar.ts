import { MoreGroup } from "./enums/MoreGroup.enum";
import { TabKey } from "./enums/TabKey.enum";
import { Activity, Bot, BookOpen, ClipboardCheck, Cpu, Film, GraduationCap, House, Images, LayoutGrid, Music, PenLine, ScanLine, ScanText, Settings, Swords, TrendingUp, TvMinimal, Wallet, Workflow, Users, type LucideIcon } from "lucide-react";

export { MoreGroup, TabKey };

export type TabLink = { href: string; label: string };
export type MainTab = { key: TabKey; href: string; label: string; icon: LucideIcon; children: TabLink[] };
/** Một trang kỹ thuật ở tab "Hệ thống". */
export type MoreDestination = {
  /** Đường dẫn trang. */
  href: string;
  /** Tên hiển thị trên thẻ. */
  label: string;
  /** Mô tả một dòng bằng lời thường. */
  description: string;
  /** Biểu tượng của thẻ. */
  icon: LucideIcon;
  /** Nhóm hiển thị ở trang /studio. */
  group: MoreGroup;
};

/** Nhãn và thứ tự hiển thị của các nhóm ở tab "Hệ thống". */
export const MORE_GROUPS: { key: MoreGroup; label: string; hint: string }[] = [
  { key: MoreGroup.Pipeline, label: "Dây chuyền làm video", hint: "Từ kịch bản tới video đã dựng" },
  { key: MoreGroup.Library, label: "Kho và thị trường", hint: "Tài nguyên đã tạo và thứ đang nổi" },
  { key: MoreGroup.Machines, label: "Máy và hạn mức", hint: "Máy dựng, AI và tiền" },
  { key: MoreGroup.Learning, label: "Học hỏi và cài đặt", hint: "Để dây chuyền đúng gu khán giả, và tài khoản" },
];

/** Các trang kỹ thuật gom ở tab "Hệ thống" — mỗi thẻ một việc, mô tả bằng lời thường. */
export const MORE_DESTINATIONS: MoreDestination[] = [
  { href: "/studio/workflow", label: "Quy trình", description: "Bật tắt từng bước của dây chuyền", icon: Workflow, group: MoreGroup.Pipeline },
  { href: "/studio/web-writer", label: "Viết bằng web", description: "Truyện đang viết trên Gemini / ChatGPT", icon: PenLine, group: MoreGroup.Pipeline },
  { href: "/studio/script-review", label: "Kiểm kịch bản", description: "Điểm và lỗi của kịch bản", icon: ScanText, group: MoreGroup.Pipeline },
  { href: "/studio/room/post", label: "Kiểm video", description: "Chấm chất lượng video đã dựng", icon: ClipboardCheck, group: MoreGroup.Pipeline },
  { href: "/studio/assets", label: "Thư viện ảnh", description: "Ảnh, âm thanh, kịch bản đã tạo", icon: Images, group: MoreGroup.Library },
  { href: "/studio/music", label: "Nhạc", description: "Nhạc nền cho video", icon: Music, group: MoreGroup.Library },
  { href: "/trends", label: "Xu hướng", description: "Chủ đề đang nổi để làm tiếp", icon: TrendingUp, group: MoreGroup.Library },
  { href: "/studio/ai/team", label: "Đội AI", description: "Ai đang làm việc gì, model và dự phòng", icon: Users, group: MoreGroup.Machines },
  { href: "/studio/ai", label: "AI theo việc", description: "Chuỗi AI từng việc và thống kê dùng", icon: Bot, group: MoreGroup.Machines },
  { href: "/studio/ai/trace", label: "Theo dõi AI", description: "Lượt gọi, độ trễ, lỗi và hạn mức nguồn", icon: ScanLine, group: MoreGroup.Machines },
  { href: "/studio/gpu", label: "GPU", description: "Máy dựng và hàng chờ", icon: Cpu, group: MoreGroup.Machines },
  { href: "/studio/monitor", label: "Tình trạng hệ thống", description: "Việc đang chạy và lỗi gần đây", icon: Activity, group: MoreGroup.Machines },
  { href: "/usage", label: "Hạn mức và chi phí", description: "Hạn mức còn lại và chi phí AI đã dùng", icon: Wallet, group: MoreGroup.Machines },
  { href: "/studio/lessons", label: "Kinh nghiệm AI", description: "Bài học AI đã rút ra", icon: GraduationCap, group: MoreGroup.Learning },
  { href: "/studio/rivals", label: "Đối thủ", description: "Khung truyện đối thủ AI đang học", icon: Swords, group: MoreGroup.Learning },
  { href: "/settings/ai", label: "Cài đặt", description: "AI, giọng đọc, key, thông báo", icon: Settings, group: MoreGroup.Learning },
];


/** 4 mục điều hướng chính: thanh tab đáy trên điện thoại, nhóm bên trái trên máy tính. */
export const MAIN_TABS: MainTab[] = [
  { key: TabKey.Today, href: "/", label: "Hôm nay", icon: House, children: [] },
  { key: TabKey.Stories, href: "/stories", label: "Truyện", icon: BookOpen, children: [{ href: "/series/new", label: "Truyện mới" }] },
  { key: TabKey.Video, href: "/videos", label: "Video", icon: Film, children: [] },
  { key: TabKey.Channel, href: "/studio/analytics", label: "Kênh", icon: TvMinimal, children: [
    { href: "/studio/analytics", label: "Hiệu quả kênh" },
    { href: "/trends", label: "Xu hướng" },
  ] },
  { key: TabKey.System, href: "/studio", label: "Hệ thống", icon: LayoutGrid, children: [{ href: "/studio/ai/team", label: "Đội AI" }, { href: "/studio/ai/trace", label: "Theo dõi AI" }] },
];

const TAB_PREFIXES: [TabKey, string[]][] = [
  [TabKey.Stories, ["/stories", "/series", "/lich-su", "/chapters"]],
  [TabKey.Video, ["/videos"]],
  [TabKey.Channel, ["/studio/analytics", "/trends"]],
];

/** Trang một video (và Xưởng phim của nó) thuộc Truyện; danh sách /videos thuộc mục Video. */
const VIDEO_DETAIL_PATH = /^\/videos\/\d+(\/|$)/u;

function pathIn(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * Tab chứa trang hiện tại; trang lạ rơi vào "Hệ thống". Chưa biết đường dẫn (đang tải) thì không tô tab nào.
 * @param pathname - đường dẫn hiện tại, rỗng khi đang tải
 * @returns khoá tab, hoặc null khi chưa biết đường dẫn
 */
export function activeTabKey(pathname: string): TabKey | null {
  if (!pathname) return null;
  if (pathname === "/") return TabKey.Today;
  if (VIDEO_DETAIL_PATH.test(pathname)) return TabKey.Stories;
  const found = TAB_PREFIXES.find(([, prefixes]) => prefixes.some(prefix => pathIn(pathname, prefix)));

  return found ? found[0] : TabKey.System;
}
