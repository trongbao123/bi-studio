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

export const WORKSPACE_GROUPS: StudioGroup[] = [
  { label: "Nâng cao", icon: GitFork, links: [
    { path: "/studio", label: "Điều phối sản xuất", icon: LayoutDashboard },
    { path: "/studio/crew", label: "Luồng đoàn phim", icon: GitFork },
    { path: "/studio/inbox", label: "Hộp thư điều hành", icon: Inbox },
    { path: "/studio/pipeline", label: "Dây chuyền", icon: GitFork },
    { path: "/studio/tasks", label: "Công việc", icon: ListTodo },
    { path: "/studio/approvals", label: "Kiểm duyệt", icon: ClipboardCheck },
    { path: "/studio/edit", label: "Xưởng dựng phim", icon: Clapperboard },
    { path: "/studio/assets", label: "Kho tài nguyên", icon: Archive },
    { path: "/trends", label: "Xu hướng", icon: TrendingUp },
    { path: "/studio/monitor", label: "Live Monitor", icon: Activity },
    { path: "/studio/resources", label: "Chi phí & hạn mức", icon: Gauge },
    { path: "/studio/gpu", label: "Hạ tầng", icon: Cpu },
    { path: "/studio/workflow", label: "Quy trình và cấu hình", icon: Settings2 },
    { path: "/studio/lessons", label: "Kinh nghiệm AI", icon: NotebookPen },
  ] },
];

/** Search and breadcrumbs can also deep-link to views within a workspace. */
export const STUDIO_GROUPS: StudioGroup[] = [
  { label: "Điều hành", icon: LayoutDashboard, links: WORKSPACE_PRIMARY },
  ...WORKSPACE_GROUPS,
  { label: "Chế độ xem", icon: FolderOpen, links: [
    { path: "/studio/crew", view: "org", label: "Sơ đồ tổ chức", icon: Network },
    { path: "/studio/assets", kind: "scripts", label: "Kịch bản", icon: FileText },
    { path: "/studio/assets", kind: "media", label: "Hình ảnh & Video", icon: Archive },
    { path: "/studio/assets", kind: "audio", label: "Âm thanh", icon: AudioLines },
    { path: "/studio/analytics", hash: "youtube-channels", label: "Kênh YouTube", icon: TvMinimal },
  ] },
];
