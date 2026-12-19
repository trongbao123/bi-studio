import { STUDIO_GROUPS, WORKSPACE_PRIMARY, sectionOf } from "./studio/navigation";
import type { LucideIcon } from "lucide-react";

export type NavItem = { href: string; label: string; short: string; icon: LucideIcon; match: (path: string) => boolean };

/** Một menu duy nhất — sinh từ `WORKSPACE_PRIMARY` (menu thật trên màn hình). Dùng cho ⌘K ("Đi tới"). */
export const NAV: NavItem[] = WORKSPACE_PRIMARY.map((item) => ({
  href: item.path, label: item.label, short: item.label, icon: item.icon,
  match: (p: string) => (item.path === "/" ? p === "/" : sectionOf(p)?.path === item.path || p.startsWith(item.path)),
}));

const CRUMBS: [RegExp, (m: RegExpMatchArray) => string[]][] = [
  [/^\/$/, () => ["Tổng quan"]],
  [/^\/stories/, () => ["Truyện"]],
  [/^\/series$/, () => ["Truyện"]],
  [/^\/series\/new$/, () => ["Truyện", "Truyện mới"]],
  [/^\/series\/(\d+)/, (m) => ["Truyện", `#${m[1]}`]],
  [/^\/chapters\/(\d+)/, (m) => ["Truyện", `Chương #${m[1]}`]],
  [/^\/videos$/, () => ["Video"]],
  [/^\/videos\/(\d+)\/edit/, (m) => ["Video", "Xưởng phim", `#${m[1]}`]],
  [/^\/videos\/(\d+)/, (m) => ["Video", `#${m[1]}`]],
  [/^\/lich-su/, () => ["Truyện", "Đề tài lịch sử"]],
  [/^\/studio\/pipeline\/(\d+)$/, (m) => ["Video", "Ma trận phân cảnh", `#${m[1]}`]],
  [/^\/studio\/edit\/(\d+)/, (m) => ["Video", "Dựng phim", `#${m[1]}`]],
  [/^\/usage/, () => ["Hệ thống", "Chi phí & hạn mức"]],
];

/** Đường dẫn → các đoạn breadcrumb (không gọi dữ liệu: layout phải rẻ). */
export function crumbsOf(path: string, assetKind?: string | null): string[] {
  if (path === "/studio/assets" && assetKind) {
    const library = STUDIO_GROUPS.flatMap(group => group.links).find(item => item.path === path && item.kind === assetKind);
    if (library) return ["Thư viện", library.label];
  }
  for (const [re, f] of CRUMBS) {
    const m = path.match(re);
    if (m) return f(m);
  }
  const section = sectionOf(path);
  if (section) {
    const tab = [...section.tabs].sort((a, b) => b.path.length - a.path.length).find(item => path === item.path || path.startsWith(`${item.path}/`));
    const detail = tab && path.length > tab.path.length ? path.slice(tab.path.length + 1) : "";
    const trail = [section.label, ...(tab ? [tab.label] : [])];
    return detail ? [...trail, `#${detail}`] : trail;
  }
  return ["Bi-Studio"];
}
