import { MoreGroup } from "./enums/MoreGroup.enum";
import { Activity, Bot, BookOpen, ClipboardCheck, Clapperboard, Cpu, GraduationCap, House, Images, LayoutGrid, Music, PenLine, ScanText, Settings, Swords, TrendingUp, TvMinimal, Wallet, Workflow, Users, type LucideIcon } from "lucide-react";

export { MoreGroup };

export type TabKey = "today" | "videos" | "series" | "channel" | "more";
export type TabLink = { href: string; label: string };
export type MainTab = { key: TabKey; href: string; label: string; icon: LucideIcon; children: TabLink[] };
/** Một trang phụ ở tab "Thêm". */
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

/** Nhãn và thứ tự hiển thị của các nhóm ở tab "Thêm". */
export const MORE_GROUPS: { key: MoreGroup; label: string }[] = [
  { key: MoreGroup.Daily, label: "Hay dùng" },
  { key: MoreGroup.System, label: "Cài đặt & hệ thống" },
];

/** Các trang phụ gom ở tab "Thêm" — mỗi thẻ một việc, mô tả bằng lời thường. */
export const MORE_DESTINATIONS: MoreDestination[] = [
  { href: "/studio/web-writer", label: "Viết bằng web", description: "Truyện đang viết trên Gemini / ChatGPT", icon: PenLine, group: MoreGroup.Daily },
  { href: "/studio/script-review", label: "Kiểm kịch bản", description: "Điểm và lỗi của kịch bản", icon: ScanText, group: MoreGroup.Daily },
  { href: "/studio/room/post", label: "Kiểm video", description: "Chấm chất lượng video đã dựng", icon: ClipboardCheck, group: MoreGroup.Daily },
  { href: "/studio/crew", label: "Đoàn phim AI", description: "Ai đang làm việc gì", icon: Users, group: MoreGroup.Daily },
  { href: "/studio/assets", label: "Thư viện ảnh", description: "Ảnh, âm thanh, kịch bản đã tạo", icon: Images, group: MoreGroup.Daily },
  { href: "/studio/music", label: "Nhạc", description: "Nhạc nền cho video", icon: Music, group: MoreGroup.Daily },
  { href: "/trends", label: "Xu hướng", description: "Chủ đề đang nổi để làm tiếp", icon: TrendingUp, group: MoreGroup.Daily },
  { href: "/usage", label: "Chi phí AI", description: "Hạn mức và tiền đã dùng", icon: Wallet, group: MoreGroup.Daily },
  { href: "/studio/workflow", label: "Quy trình", description: "Bật tắt từng bước của dây chuyền", icon: Workflow, group: MoreGroup.System },
  { href: "/studio/ai", label: "AI theo việc", description: "Chuỗi AI từng việc và thống kê dùng", icon: Bot, group: MoreGroup.System },
  { href: "/studio/gpu", label: "GPU", description: "Máy dựng và hàng chờ", icon: Cpu, group: MoreGroup.System },
  { href: "/studio/monitor", label: "Tình trạng hệ thống", description: "Việc đang chạy và lỗi gần đây", icon: Activity, group: MoreGroup.System },
  { href: "/studio/lessons", label: "Kinh nghiệm AI", description: "Bài học AI đã rút ra", icon: GraduationCap, group: MoreGroup.System },
  { href: "/studio/rivals", label: "Đối thủ", description: "Khung truyện đối thủ AI đang học", icon: Swords, group: MoreGroup.System },
  { href: "/settings/ai", label: "Cài đặt", description: "AI, giọng đọc, tài khoản", icon: Settings, group: MoreGroup.System },
];

/** 5 mục điều hướng chính: thanh tab đáy trên điện thoại, nhóm bên trái trên máy tính. */
export const MAIN_TABS: MainTab[] = [
  { key: "today", href: "/", label: "Hôm nay", icon: House, children: [] },
  { key: "videos", href: "/videos", label: "Video", icon: Clapperboard, children: [
    { href: "/videos?loc=review", label: "Chờ duyệt" },
    { href: "/studio/edit", label: "Xưởng phim" },
  ] },
  { key: "series", href: "/series", label: "Truyện", icon: BookOpen, children: [{ href: "/series/new", label: "Truyện mới" }] },
  { key: "channel", href: "/studio/analytics", label: "Kênh", icon: TvMinimal, children: [
    { href: "/studio/analytics", label: "Hiệu quả kênh" },
    { href: "/trends", label: "Xu hướng" },
    { href: "/usage", label: "Chi phí AI" },
  ] },
  { key: "more", href: "/studio", label: "Thêm", icon: LayoutGrid, children: MORE_DESTINATIONS.filter(item => !["/trends", "/usage"].includes(item.href)).map(({ href, label }) => ({ href, label })) },
];

const TAB_PREFIXES: [TabKey, string[]][] = [
  ["videos", ["/videos", "/studio/edit", "/studio/pipeline"]],
  ["series", ["/series", "/lich-su", "/chapters"]],
  ["channel", ["/studio/analytics", "/trends", "/usage"]],
];

function pathIn(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** Tab chứa trang hiện tại; trang lạ rơi vào "Thêm". Chưa biết đường dẫn (đang tải) thì không tô tab nào. */
export function activeTabKey(pathname: string): TabKey | null {
  if (!pathname) return null;
  if (pathname === "/") return "today";
  const found = TAB_PREFIXES.find(([, prefixes]) => prefixes.some(prefix => pathIn(pathname, prefix)));
  return found ? found[0] : "more";
}
