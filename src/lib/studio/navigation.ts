import { Activity, Archive, BookOpen, Clapperboard, ClipboardCheck, Cpu, FileText, FolderOpen, Gauge, GitFork, Inbox, LayoutDashboard, ListTodo, Network, NotebookPen, Settings2, Sparkles, TrendingUp, TvMinimal, AudioLines, type LucideIcon } from "lucide-react";

export type StudioDestination = { path: string; label: string; icon: LucideIcon; view?: string; kind?: string; hash?: string };
export type StudioGroup = { label: string; icon: LucideIcon; links: StudioDestination[] };

/** Resolve the exact view used by Studio navigation and quick search. */
export function studioHref({ path, view, kind, hash }: StudioDestination): string {
  if (hash) return `${path}#${hash}`;
  if (view) return `${path}?view=${view}`;
  if (kind && kind !== "media") return `${path}?kind=${kind}`;
  return path;
}


/**
 * Một menu duy nhất cho mọi trang. 5 việc chính nằm phẳng (không gấp), còn lại gộp vào một mục
 * "Nâng cao" — các trang chuyên sâu của đoàn phim AI vẫn còn nguyên, chỉ không chiếm chỗ ở cấp 1.
 */
export const WORKSPACE_PRIMARY: StudioDestination[] = [
  { path: "/", label: "Tổng quan", icon: LayoutDashboard },
  { path: "/videos", label: "Video", icon: Clapperboard },
  { path: "/series", label: "Truyện", icon: BookOpen },
  { path: "/studio/analytics", label: "Phân tích", icon: TvMinimal },
  { path: "/settings/ai", label: "Cài đặt", icon: Sparkles },
];

/**
 * Một nhóm việc trong "Nâng cao": mục trên menu trỏ về tab đầu, các trang cùng nhóm hiện thành
 * thanh tab ở đầu trang (`SectionTabs`) — menu chỉ còn 5 dòng thay vì 14 trang rời.
 */
export type StudioSection = StudioDestination & { tabs: StudioDestination[]; also?: string[] };

export const STUDIO_SECTIONS: StudioSection[] = [
  { path: "/studio", label: "Sản xuất", icon: LayoutDashboard, tabs: [
    { path: "/studio", label: "Điều phối", icon: LayoutDashboard },
    { path: "/studio/pipeline", label: "Bản dựng", icon: GitFork },
    { path: "/studio/monitor", label: "Đang chạy", icon: Activity },
    { path: "/studio/tasks", label: "Lịch sử việc", icon: ListTodo },
    { path: "/studio/crew", label: "Đoàn phim AI", icon: GitFork },
  ] },
  { path: "/studio/inbox", label: "Cần xử lý", icon: Inbox, tabs: [], also: ["/studio/approvals"] },
  { path: "/studio/edit", label: "Xưởng dựng", icon: Clapperboard, tabs: [
    { path: "/studio/edit", label: "Xưởng dựng phim", icon: Clapperboard },
    { path: "/studio/assets", label: "Kho tài nguyên", icon: Archive },
  ] },
  { path: "/studio/resources", label: "Chi phí & GPU", icon: Gauge, also: ["/usage"], tabs: [
    { path: "/studio/resources", label: "Chi phí & hạn mức", icon: Gauge },
    { path: "/studio/gpu", label: "Hạ tầng GPU", icon: Cpu },
  ] },
  { path: "/studio/workflow", label: "Cấu hình AI", icon: Settings2, tabs: [
    { path: "/studio/workflow", label: "Quy trình", icon: Settings2 },
    { path: "/studio/lessons", label: "Kinh nghiệm AI", icon: NotebookPen },
  ] },
];

/** Phân tích nằm ở menu chính nhưng cũng có tab (Kênh · Xu hướng). */
export const ANALYTICS_SECTION: StudioSection = { path: "/studio/analytics", label: "Phân tích", icon: TvMinimal, tabs: [
  { path: "/studio/analytics", label: "Hiệu quả kênh", icon: TvMinimal },
  { path: "/trends", label: "Xu hướng", icon: TrendingUp },
] };

function pathIn(pathname: string, path: string): boolean {
  return path === "/studio" ? pathname === path : pathname === path || pathname.startsWith(`${path}/`);
}

/** Nhóm chứa trang hiện tại (theo tab hoặc đường dẫn phụ như /usage, /studio/approvals). */
export function sectionOf(pathname: string): StudioSection | undefined {
  return [...STUDIO_SECTIONS, ANALYTICS_SECTION].find(section =>
    [section.path, ...section.tabs.map(tab => tab.path), ...(section.also ?? [])].some(path => pathIn(pathname, path)));
}

export const WORKSPACE_GROUPS: StudioGroup[] = [
  { label: "Nâng cao", icon: GitFork, links: STUDIO_SECTIONS },
];

/** Search and breadcrumbs can also deep-link to views within a workspace. */
export const STUDIO_GROUPS: StudioGroup[] = [
  { label: "Điều hành", icon: LayoutDashboard, links: WORKSPACE_PRIMARY },
  ...STUDIO_SECTIONS.filter(section => section.tabs.length).map(section => ({ label: section.label, icon: section.icon, links: section.tabs })),
  { label: "Phân tích", icon: TvMinimal, links: ANALYTICS_SECTION.tabs },
  { label: "Chế độ xem", icon: FolderOpen, links: [
    { path: "/studio/crew", view: "org", label: "Sơ đồ tổ chức", icon: Network },
    { path: "/studio/assets", kind: "scripts", label: "Kịch bản", icon: FileText },
    { path: "/studio/assets", kind: "media", label: "Hình ảnh & Video", icon: Archive },
    { path: "/studio/assets", kind: "audio", label: "Âm thanh", icon: AudioLines },
    { path: "/studio/inbox", view: "approvals", label: "Chờ duyệt", icon: ClipboardCheck },
  ] },
];
