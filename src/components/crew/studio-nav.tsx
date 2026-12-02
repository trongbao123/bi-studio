"use client";

import { Activity, Archive, AudioLines, ChevronDown, ClipboardCheck, Clapperboard, Cpu, FileText, FolderOpen, Gauge, GitFork, Inbox, LayoutDashboard, ListTodo, Menu, Network, NotebookPen, Server, Settings2, Sparkles, TrendingUp, TvMinimal, Users, type LucideIcon } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";

type StudioDestination = { path: string; label: string; icon: LucideIcon; view?: string; kind?: string; hash?: string };
type StudioGroup = { label: string; icon: LucideIcon; links: StudioDestination[] };

const STUDIO_GROUPS: StudioGroup[] = [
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
    { path: "/studio/gpu", label: "GPU", icon: Cpu },
    { path: "/settings/ai", label: "Cài đặt AI", icon: Sparkles },
  ] },
];

type CurrentStudioRoute = { pathname: string; assetKind: string; crewView: string | null };

/** Group the actual Studio destinations and select a link by route and view. */
export function StudioNavigation({ pending = false }: { pending?: boolean }) {
  return pending ? <StudioLinks pathname="" assetKind="media" crewView={null} /> : <CurrentStudioLinks />;
}

function CurrentStudioLinks() {
  const pathname = usePathname();
  const query = useSearchParams();
  return <StudioLinks pathname={pathname} assetKind={query.get("kind") ?? "media"} crewView={query.get("view")} />;
}

function StudioLinks(route: CurrentStudioRoute) {
  const mobileMenu = useRef<HTMLDetailsElement>(null);
  function closeMobileMenu() {
    if (mobileMenu.current) mobileMenu.current.open = false;
  }
  const items = (
    <nav aria-label="Studio" className="flex flex-col gap-2">
      {STUDIO_GROUPS.map((group) => <StudioGroupMenu key={group.label} group={group} route={route} onNavigate={closeMobileMenu} />)}
    </nav>
  );
  return (
    <>
      <div className="hidden lg:block">{items}</div>
      <details ref={mobileMenu} className="relative lg:hidden">
        <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-md border border-white/10 px-3 text-sm">
          <Menu className="size-4" aria-hidden="true" /> Menu Studio <ChevronDown className="size-3.5" aria-hidden="true" />
        </summary>
        <div className="absolute right-0 top-full z-30 mt-1 max-h-[65dvh] w-60 overflow-auto rounded-lg border border-zinc-700 bg-zinc-950 p-3 shadow-xl">{items}</div>
      </details>
    </>
  );
}

function StudioGroupMenu({ group, route, onNavigate }: { group: StudioGroup; route: CurrentStudioRoute; onNavigate: () => void }) {
  const { icon: GroupIcon, label, links } = group;
  return (
    <details open className="group/menu">
      <summary aria-label={label} title={label} className="flex min-h-8 cursor-pointer list-none items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px] font-semibold text-zinc-200 hover:bg-white/5 lg:[[data-collapsed=true]_&]:justify-center lg:[[data-collapsed=true]_&]:px-0">
        <GroupIcon className="size-4 shrink-0 text-indigo-300" aria-hidden="true" />
        <span className="flex-1 lg:[[data-collapsed=true]_&]:hidden">{label}</span>
        <ChevronDown className="size-3.5 shrink-0 -rotate-90 text-muted group-open/menu:rotate-0 lg:[[data-collapsed=true]_&]:hidden" aria-hidden="true" />
      </summary>
      <div className="flex flex-col gap-0.5">
        {links.map((destination) => <StudioLink key={studioHref(destination)} destination={destination} route={route} onNavigate={onNavigate} />)}
      </div>
    </details>
  );
}

function studioHref({ path, view, kind, hash }: StudioDestination): string {
  if (hash) return `${path}#${hash}`;
  if (view) return `${path}?view=${view}`;
  if (kind && kind !== "media") return `${path}?kind=${kind}`;
  return path;
}

function studioDestinationActive(destination: StudioDestination, route: CurrentStudioRoute): boolean {
  const { path, view, kind, hash } = destination;
  const matches = route.pathname === path || (path !== "/studio" && route.pathname.startsWith(`${path}/`));
  if (hash || !matches) return false;
  if (path === "/studio/crew") return (view === "org") === (route.crewView === "org");
  return !kind || kind === route.assetKind;
}

function StudioLink({ destination, route, onNavigate }: { destination: StudioDestination; route: CurrentStudioRoute; onNavigate: () => void }) {
  const { label, icon: Icon } = destination;
  const active = studioDestinationActive(destination, route);
  return (
    <Link href={studioHref(destination)} onNavigate={onNavigate} aria-label={label} title={label} aria-current={active ? "page" : undefined}
      className={`flex min-h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-md border px-2.5 py-1.5 pl-7 text-[13px] font-medium transition-colors lg:min-h-8
        ${active ? "border-indigo-300/20 bg-indigo-400/15 text-white" : "border-transparent text-zinc-300 hover:border-white/10 hover:bg-white/5 hover:text-foreground"}`}>
      <Icon aria-hidden="true" className="hidden size-4 shrink-0 text-indigo-300 lg:[[data-collapsed=true]_&]:block" />
      <span>{label}</span><LinkPending />
    </Link>
  );
}

function LinkPending() {
  const { pending } = useLinkStatus();
  return pending && <span role="status" aria-label="Đang mở" className="ml-auto size-3 shrink-0 rounded-full border border-current border-r-transparent text-cyan-300 motion-safe:animate-spin" />;
}
