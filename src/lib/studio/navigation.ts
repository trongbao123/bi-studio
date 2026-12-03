import { Activity, BookOpen, Landmark, Archive, AudioLines, ClipboardCheck, Clapperboard, Cpu, FileText, FolderOpen, Gauge, GitFork, Inbox, LayoutDashboard, ListTodo, Network, NotebookPen, Server, Settings2, Sparkles, TrendingUp, TvMinimal, type LucideIcon } from "lucide-react";

export type StudioDestination = { path: string; label: string; icon: LucideIcon; view?: string; kind?: string; hash?: string };
export type StudioGroup = { label: string; icon: LucideIcon; links: StudioDestination[] };

/** Resolve the exact view used by Studio navigation and quick search. */
export function studioHref({ path, view, kind, hash }: StudioDestination): string {
  if (hash) return `${path}#${hash}`;
  if (view) return `${path}?view=${view}`;
  if (kind && kind !== "media") return `${path}?kind=${kind}`;
  return path;
}


/** Global destinations appear once. Alternate views remain available inside their workspace. */
export const WORKSPACE_PRIMARY: StudioDestination[] = [
  { path: "/studio", label: "Tổng quan studio", icon: LayoutDashboard },
  { path: "/studio/crew", label: "Luồng đoàn phim", icon: GitFork },
  { path: "/studio/inbox", label: "Hộp thư điều hành", icon: Inbox },
];

export const WORKSPACE_GROUPS: StudioGroup[] = [
  { label: "Sản xuất", icon: Clapperboard, links: [
    { path: "/studio/pipeline", label: "Dây chuyền", icon: GitFork },
    { path: "/studio/tasks", label: "Công việc", icon: ListTodo },
    { path: "/studio/approvals", label: "Kiểm duyệt", icon: ClipboardCheck },
    { path: "/studio/edit", label: "Xưởng dựng phim", icon: Clapperboard },
  ] },
  { label: "Nội dung", icon: FolderOpen, links: [
    { path: "/", label: "Xưởng truyện", icon: LayoutDashboard },
    { path: "/series", label: "Truyện", icon: BookOpen },
    { path: "/videos", label: "Video", icon: Clapperboard },
    { path: "/lich-su", label: "Kênh lịch sử", icon: Landmark },
    { path: "/studio/assets", label: "Kho tài nguyên", icon: Archive },
  ] },
  { label: "Tăng trưởng", icon: TrendingUp, links: [
    { path: "/trends", label: "Xu hướng", icon: TrendingUp },
    { path: "/studio/analytics", label: "Phân tích YouTube", icon: TvMinimal },
  ] },
  { label: "Hệ thống", icon: Server, links: [
    { path: "/studio/monitor", label: "Live Monitor", icon: Activity },
    { path: "/studio/resources", label: "Chi phí & hạn mức", icon: Gauge },
    { path: "/studio/gpu", label: "Hạ tầng", icon: Cpu },
    { path: "/studio/workflow", label: "Quy trình và cấu hình", icon: Settings2 },
    { path: "/studio/lessons", label: "Kinh nghiệm AI", icon: NotebookPen },
    { path: "/settings/ai", label: "Cài đặt AI", icon: Sparkles },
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
