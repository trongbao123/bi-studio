import { Activity, Bot, BookOpen, ClipboardCheck, Clapperboard, Cpu, GraduationCap, House, Images, LayoutGrid, Music, ScanText, Settings, TrendingUp, TvMinimal, Wallet, Workflow, Users, type LucideIcon } from "lucide-react";

export type TabKey = "today" | "videos" | "series" | "channel" | "more";
export type TabLink = { href: string; label: string };
export type MainTab = { key: TabKey; href: string; label: string; icon: LucideIcon; children: TabLink[] };
export type MoreDestination = { href: string; label: string; description: string; icon: LucideIcon };

/** Các trang phụ gom ở tab "Thêm" — mỗi thẻ một việc, mô tả bằng lời thường. */
export const MORE_DESTINATIONS: MoreDestination[] = [
  { href: "/studio/workflow", label: "Quy trình", description: "Bật tắt từng bước của dây chuyền", icon: Workflow },
  { href: "/studio/crew", label: "Đoàn phim AI", description: "Ai đang làm việc gì", icon: Users },
  { href: "/studio/script-review", label: "Kiểm kịch bản", description: "Điểm và lỗi của kịch bản", icon: ScanText },
  { href: "/studio/room/post", label: "Kiểm video", description: "Chấm chất lượng video đã dựng", icon: ClipboardCheck },
  { href: "/studio/ai", label: "AI theo việc", description: "Chuỗi AI từng việc và thống kê dùng", icon: Bot },
  { href: "/studio/music", label: "Nhạc", description: "Nhạc nền cho video", icon: Music },
  { href: "/studio/assets", label: "Thư viện ảnh", description: "Ảnh, âm thanh, kịch bản đã tạo", icon: Images },
  { href: "/studio/gpu", label: "GPU", description: "Máy dựng và hàng chờ", icon: Cpu },
  { href: "/studio/monitor", label: "Tình trạng hệ thống", description: "Việc đang chạy và lỗi gần đây", icon: Activity },
  { href: "/studio/lessons", label: "Kinh nghiệm AI", description: "Bài học AI đã rút ra", icon: GraduationCap },
  { href: "/trends", label: "Xu hướng", description: "Chủ đề đang nổi để làm tiếp", icon: TrendingUp },
  { href: "/usage", label: "Chi phí AI", description: "Hạn mức và tiền đã dùng", icon: Wallet },
  { href: "/settings/ai", label: "Cài đặt", description: "AI, giọng đọc, tài khoản", icon: Settings },
];

/** 5 mục điều hướng chính: thanh tab đáy trên điện thoại, nhóm bên trái trên máy tính. */
export const MAIN_TABS: MainTab[] = [
  { key: "today", href: "/", label: "Hôm nay", icon: House, children: [] },
  { key: "videos", href: "/videos", label: "Video", icon: Clapperboard, children: [
    { href: "/videos?loc=review", label: "Chờ duyệt" },
    { href: "/studio/edit", label: "Bản xuất" },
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
