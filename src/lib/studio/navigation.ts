import { Activity, Archive, BookOpen, Clapperboard, ClipboardCheck, FileText, FolderOpen, GitFork, Inbox, LayoutDashboard, Network, NotebookPen, Settings2, Swords, Sparkles, TrendingUp, TvMinimal, AudioLines, Music, type LucideIcon } from "lucide-react";

export type StudioDestination = { path: string; label: string; icon: LucideIcon; view?: string; kind?: string; hash?: string };
export type StudioGroup = { label: string; icon: LucideIcon; links: StudioDestination[] };

/** Resolve the exact view used by Studio navigation and quick search. */
export function studioHref({ path, view, kind, hash }: StudioDestination): string {
  if (hash) return `${path}#${hash}`;
  if (view) return path === "/videos" ? `${path}?loc=${view}` : `${path}?view=${view}`;
  if (kind && kind !== "media") return `${path}?kind=${kind}`;
  return path;
}


/**
 * Một menu duy nhất cho mọi trang. 5 việc chính nằm phẳng (không gấp), còn lại gộp vào một mục
 * "Nâng cao" — các trang chuyên sâu của đoàn phim AI vẫn còn nguyên, chỉ không chiếm chỗ ở cấp 1.
 */
/**
 * Một nhóm trên menu: mục menu trỏ về tab đầu, các trang cùng nhóm là các tab của nhóm. Video là chỗ DUY NHẤT quản lý video (tab theo trạng thái) — không còn trang danh sách trùng.
 */
export type StudioSection = StudioDestination & { tabs: StudioDestination[]; also?: string[] };

/** Mục Kênh: hiệu quả kênh và xu hướng. */
export const ANALYTICS_SECTION: StudioSection = { path: "/studio/analytics", label: "Kênh", icon: TvMinimal, tabs: [
  { path: "/studio/analytics", label: "Hiệu quả kênh", icon: TvMinimal },
  { path: "/trends", label: "Xu hướng", icon: TrendingUp },
] };

export const STUDIO_SECTIONS: StudioSection[] = [
  { path: "/studio/edit", label: "Thư viện", icon: Archive, tabs: [
    { path: "/studio/edit", label: "Xưởng phim", icon: Clapperboard },
    { path: "/studio/assets", label: "Tài nguyên", icon: Archive },
    { path: "/studio/music", label: "Nhạc AI", icon: Music },
  ] },
  { path: "/studio/monitor", label: "Hệ thống", icon: Activity, also: ["/usage", "/studio/tasks", "/studio/resources", "/studio/gpu"], tabs: [
    { path: "/studio/monitor", label: "Tình trạng", icon: Activity },
    { path: "/studio/crew", label: "Đoàn phim AI", icon: GitFork },
    { path: "/studio/script-review", label: "Kiểm kịch bản", icon: FileText },
    { path: "/studio/room/post", label: "QC video", icon: ClipboardCheck },
  ] },
  { path: "/settings/ai", label: "Cài đặt", icon: Sparkles, tabs: [
    { path: "/settings/ai", label: "AI & giọng", icon: Sparkles },
    { path: "/studio/workflow", label: "Quy trình", icon: Settings2 },
    { path: "/studio/lessons", label: "Kinh nghiệm AI", icon: NotebookPen },
    { path: "/studio/rivals", label: "Đối thủ", icon: Swords },
  ] },
];

/** Mục Hệ thống trên menu: nhóm tình trạng và các trang kỹ thuật. */
const SYSTEM_SECTION = STUDIO_SECTIONS.find(section => section.path === "/studio/monitor") ?? STUDIO_SECTIONS[0];

/** Menu phẳng 4 mục, không mục gấp: Hôm nay · Truyện · Kênh · Hệ thống. */
export const WORKSPACE_PRIMARY: StudioDestination[] = [
  { path: "/", label: "Hôm nay", icon: LayoutDashboard },
  { path: "/stories", label: "Truyện", icon: BookOpen },
  ANALYTICS_SECTION,
  SYSTEM_SECTION,
];

function pathIn(pathname: string, path: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`);
}

/** Nhóm chứa trang hiện tại (theo tab hoặc đường dẫn phụ như /usage). */
export function sectionOf(pathname: string): StudioSection | undefined {
  return [ANALYTICS_SECTION, ...STUDIO_SECTIONS].find(section =>
    [section.path, ...section.tabs.map(tab => tab.path), ...(section.also ?? [])].some(path => pathIn(pathname, path)));
}

export const WORKSPACE_GROUPS: StudioGroup[] = [];

/** Search and breadcrumbs can also deep-link to views within a workspace. */
export const STUDIO_GROUPS: StudioGroup[] = [
  { label: "Điều hành", icon: LayoutDashboard, links: WORKSPACE_PRIMARY },
  ...[ANALYTICS_SECTION, ...STUDIO_SECTIONS].map(section => ({ label: section.label, icon: section.icon, links: section.tabs })),
  { label: "Chế độ xem", icon: FolderOpen, links: [
    { path: "/studio/crew", view: "org", label: "Sơ đồ tổ chức", icon: Network },
    { path: "/studio/assets", kind: "scripts", label: "Kịch bản", icon: FileText },
    { path: "/studio/assets", kind: "media", label: "Hình ảnh & Video", icon: Archive },
    { path: "/studio/assets", kind: "audio", label: "Âm thanh", icon: AudioLines },
    { path: "/videos", view: "review", label: "Video chờ duyệt", icon: ClipboardCheck },
    { path: "/videos", view: "failed", label: "Video lỗi", icon: Inbox },
  ] },
];
