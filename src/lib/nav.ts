import { STUDIO_GROUPS, studioHref } from "./studio/navigation";
import { BookOpen, Clapperboard, Gauge, Landmark, LayoutDashboard, Sparkles, TrendingUp, Users, type LucideIcon } from "lucide-react";

export type NavItem = { href: string; label: string; short: string; icon: LucideIcon; match: (path: string) => boolean };

/** Mục điều hướng chính — dùng chung cho thanh rail (máy tính), thanh tab dưới (điện thoại) và ⌘K. */
export const NAV: NavItem[] = [
  { href: "/", label: "Xưởng truyện", short: "Xưởng", icon: LayoutDashboard, match: (p) => p === "/" },
  { href: "/series", label: "Truyện", short: "Truyện", icon: BookOpen, match: (p) => p.startsWith("/series") || p.startsWith("/chapters") },
  { href: "/videos", label: "Video", short: "Video", icon: Clapperboard, match: (p) => p.startsWith("/videos") },
  { href: "/lich-su", label: "Kênh lịch sử", short: "Lịch sử", icon: Landmark, match: (p) => p.startsWith("/lich-su") },
  { href: "/studio", label: "Đoàn phim", short: "Đoàn phim", icon: Users, match: (p) => p.startsWith("/studio") },
  { href: "/trends", label: "Xu hướng", short: "Xu hướng", icon: TrendingUp, match: (p) => p.startsWith("/trends") },
  { href: "/usage", label: "Hạn mức AI", short: "Hạn mức", icon: Gauge, match: (p) => p.startsWith("/usage") },
  { href: "/settings/ai", label: "Cài đặt AI", short: "Cài đặt", icon: Sparkles, match: (p) => p.startsWith("/settings") },
];

/** Bốn mục luôn hiện ở thanh tab dưới; phần còn lại nằm trong "Thêm". */
export const TAB_HREFS = ["/", "/series", "/videos", "/lich-su"];

const CRUMBS: [RegExp, (m: RegExpMatchArray) => string[]][] = [
  [/^\/$/, () => ["Xưởng truyện"]],
  [/^\/series$/, () => ["Truyện"]],
  [/^\/series\/new$/, () => ["Truyện", "Truyện mới"]],
  [/^\/series\/(\d+)/, (m) => ["Truyện", `#${m[1]}`]],
  [/^\/chapters\/(\d+)/, (m) => ["Truyện", `Chương #${m[1]}`]],
  [/^\/videos$/, () => ["Video"]],
  [/^\/videos\/(\d+)/, (m) => ["Video", `#${m[1]}`]],
  [/^\/lich-su/, () => ["Kênh lịch sử"]],
  [/^\/studio\/pipeline\/(\d+)$/, (m) => ["Đoàn phim", "Ma trận phân cảnh", `#${m[1]}`]],
  [/^\/studio$/, () => ["Đoàn phim"]],
  [/^\/studio\/crew$/, () => ["Đoàn phim", "Nhân sự AI"]],
  [/^\/studio\/crew\/([a-z-]+)/, (m) => ["Đoàn phim", "Nhân sự AI", m[1]]],
  [/^\/trends/, () => ["Xu hướng"]],
  [/^\/usage/, () => ["Hạn mức AI"]],
  [/^\/settings\/ai/, () => ["Cài đặt", "AI"]],
];

/** Đường dẫn → các đoạn breadcrumb (không gọi dữ liệu: layout phải rẻ). */
export function crumbsOf(path: string, assetKind?: string | null): string[] {
  if (path === "/studio/assets" && assetKind) {
    const library = STUDIO_GROUPS.flatMap(group => group.links).find(item => item.path === path && item.kind === assetKind);
    if (library) return ["Đoàn phim", library.label];
  }
  for (const [re, f] of CRUMBS) {
    const m = path.match(re);
    if (m) return f(m);
  }
  const sectionPath = path.split("/").slice(0, 3).join("/");
  if (sectionPath.startsWith("/studio/")) {
    const destination = STUDIO_GROUPS.flatMap(group => group.links).find(item => studioHref(item) === sectionPath);
    if (destination) {
      const detail = path.slice(sectionPath.length + 1);
      return detail ? ["Đoàn phim", destination.label, `#${detail}`] : ["Đoàn phim", destination.label];
    }
  }
  return ["Bi-Studio"];
}
