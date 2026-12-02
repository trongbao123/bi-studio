import { Activity, Archive, AudioLines, ClipboardCheck, Clapperboard, Cpu, FileText, FolderOpen, Gauge, GitFork, Inbox, LayoutDashboard, ListTodo, Network, NotebookPen, Server, Settings2, Sparkles, TrendingUp, TvMinimal, Users, type LucideIcon } from "lucide-react";

export type StudioDestination = { path: string; label: string; icon: LucideIcon; view?: string; kind?: string; hash?: string };
export type StudioGroup = { label: string; icon: LucideIcon; links: StudioDestination[] };

export const STUDIO_GROUPS: StudioGroup[] = [
  { label: "Điều hành", icon: LayoutDashboard, links: [
    { path: "/studio", label: "Tổng quan studio", icon: LayoutDashboard },
    { path: "/studio/inbox", label: "Hộp thư điều hành", icon: Inbox },
    { path: "/series", label: "Dự án phim", icon: FolderOpen },
  ] },
  { label: "Sản xuất", icon: Clapperboard, links: [
    { path: "/studio/pipeline", label: "Dây chuyền", icon: GitFork },
    { path: "/studio/edit", label: "Xưởng dựng phim", icon: Clapperboard },
    { path: "/studio/tasks", label: "Công việc", icon: ListTodo },
    { path: "/studio/approvals", label: "Kiểm duyệt", icon: ClipboardCheck },
  ] },
  { label: "Nhân sự AI", icon: Users, links: [
    { path: "/studio/crew", label: "Operations Matrix", icon: Users },
    { path: "/studio/crew", view: "org", label: "Sơ đồ tổ chức", icon: Network },
    { path: "/studio/workflow", label: "Cấu hình nhân sự", icon: Settings2 },
    { path: "/studio/lessons", label: "Kinh nghiệm AI", icon: NotebookPen },
  ] },
  { label: "Tài nguyên", icon: FolderOpen, links: [
    { path: "/studio/assets", label: "Kịch bản", icon: FileText, kind: "scripts" },
    { path: "/studio/assets", label: "Hình ảnh & Video", icon: Archive, kind: "media" },
    { path: "/studio/assets", label: "Âm thanh", icon: AudioLines, kind: "audio" },
  ] },
  { label: "Tăng trưởng", icon: TrendingUp, links: [
    { path: "/studio/analytics", label: "Kênh YouTube", icon: TvMinimal, hash: "youtube-channels" },
    { path: "/studio/analytics", label: "Phân tích hiệu suất", icon: TrendingUp },
  ] },
  { label: "Hệ thống", icon: Server, links: [
    { path: "/studio/monitor", label: "Live Monitor", icon: Activity },
    { path: "/studio/resources", label: "Chi phí & hạn mức", icon: Gauge },
    { path: "/studio/gpu", label: "Hạ tầng", icon: Cpu },
    { path: "/settings/ai", label: "Cài đặt AI", icon: Sparkles },
  ] },
];

/** Resolve the exact view used by Studio navigation and quick search. */
export function studioHref({ path, view, kind, hash }: StudioDestination): string {
  if (hash) return `${path}#${hash}`;
  if (view) return `${path}?view=${view}`;
  if (kind && kind !== "media") return `${path}?kind=${kind}`;
  return path;
}

