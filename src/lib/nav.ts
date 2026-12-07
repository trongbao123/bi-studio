import { STUDIO_GROUPS, studioHref } from "./studio/navigation";
import { BookOpen, Clapperboard, GitFork, LayoutDashboard, Sparkles, TvMinimal, type LucideIcon } from "lucide-react";

export type NavItem = { href: string; label: string; short: string; icon: LucideIcon; match: (path: string) => boolean };

/**
 * Một menu duy nhất — khớp với `WORKSPACE_PRIMARY`/`WORKSPACE_GROUPS` trong `studio/navigation.ts`
 * (nav thật đang hiện trên màn hình). Dùng cho ⌘K ("Đi tới") và tính breadcrumb.
 */
export const NAV: NavItem[] = [
  { href: "/", label: "Tổng quan", short: "Tổng quan", icon: LayoutDashboard, match: (p) => p === "/" },
  { href: "/videos", label: "Video", short: "Video", icon: Clapperboard, match: (p) => p.startsWith("/videos") },
  { href: "/series", label: "Truyện", short: "Truyện", icon: BookOpen, match: (p) => p.startsWith("/series") || p.startsWith("/chapters") || p.startsWith("/lich-su") },
  { href: "/studio/analytics", label: "Phân tích", short: "Phân tích", icon: TvMinimal, match: (p) => p.startsWith("/studio/analytics") },
  { href: "/studio", label: "Nâng cao", short: "Nâng cao", icon: GitFork, match: (p) => p.startsWith("/studio") && !p.startsWith("/studio/analytics") },
  { href: "/settings/ai", label: "Cài đặt", short: "Cài đặt", icon: Sparkles, match: (p) => p.startsWith("/settings") },
];

const CRUMBS: [RegExp, (m: RegExpMatchArray) => string[]][] = [
  [/^\/$/, () => ["Tổng quan"]],
  [/^\/series$/, () => ["Truyện"]],
  [/^\/series\/new$/, () => ["Truyện", "Truyện mới"]],
  [/^\/series\/(\d+)/, (m) => ["Truyện", `#${m[1]}`]],
  [/^\/chapters\/(\d+)/, (m) => ["Truyện", `Chương #${m[1]}`]],
  [/^\/videos$/, () => ["Video"]],
  [/^\/videos\/(\d+)/, (m) => ["Video", `#${m[1]}`]],
  [/^\/lich-su/, () => ["Truyện", "Đề tài lịch sử"]],
  [/^\/studio\/analytics/, () => ["Phân tích"]],
  [/^\/studio\/pipeline\/(\d+)$/, (m) => ["Nâng cao", "Ma trận phân cảnh", `#${m[1]}`]],
  [/^\/studio$/, () => ["Nâng cao", "Sản xuất"]],
  [/^\/studio\/inbox/, () => ["Nâng cao", "Cần xử lý"]],
  [/^\/studio\/crew$/, () => ["Nâng cao", "Đoàn phim AI"]],
  [/^\/studio\/crew\/([a-z-]+)/, (m) => ["Nâng cao", "Đoàn phim AI", m[1]]],
  [/^\/trends/, () => ["Phân tích", "Xu hướng"]],
  [/^\/usage/, () => ["Nâng cao", "Chi phí & hạn mức"]],
  [/^\/settings\/ai/, () => ["Cài đặt", "AI"]],
];

/** Đường dẫn → các đoạn breadcrumb (không gọi dữ liệu: layout phải rẻ). */
export function crumbsOf(path: string, assetKind?: string | null): string[] {
  if (path === "/studio/assets" && assetKind) {
    const library = STUDIO_GROUPS.flatMap(group => group.links).find(item => item.path === path && item.kind === assetKind);
    if (library) return ["Nâng cao", library.label];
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
      return detail ? ["Nâng cao", destination.label, `#${detail}`] : ["Nâng cao", destination.label];
    }
  }
  return ["Bi-Studio"];
}
