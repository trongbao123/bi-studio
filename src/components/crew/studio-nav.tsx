"use client";

import { ChevronDown, Menu, Activity, Archive, AudioLines, ClipboardCheck, Clapperboard, Cpu, FileText, Gauge, GitFork, LayoutDashboard, ListTodo, NotebookPen, Settings2, Sparkles, TrendingUp, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

type StudioLink = { href: string; label: string; icon: LucideIcon; kind?: string };
type StudioGroup = { label: string; links: StudioLink[] };
const NAV_ICON_SIZE = 15;

const STUDIO_GROUPS: StudioGroup[] = [
  { label: "Điều hành", links: [
    { href: "/studio", label: "Tổng quan", icon: LayoutDashboard },
    { href: "/series", label: "Dự án", icon: Clapperboard },
    { href: "/studio/pipeline", label: "Dây chuyền", icon: GitFork },
    { href: "/studio/tasks", label: "Công việc", icon: ListTodo },
    { href: "/studio/approvals", label: "Chờ duyệt", icon: ClipboardCheck },
  ] },
  { label: "Nhân sự", links: [
    { href: "/studio/crew", label: "Đội ngũ AI", icon: Users },
    { href: "/studio/lessons", label: "Kinh nghiệm", icon: NotebookPen },
  ] },
  { label: "Tài nguyên", links: [
    { href: "/studio/assets", label: "Video & ảnh", icon: Archive, kind: "media" },
    { href: "/studio/assets", label: "Âm thanh", icon: AudioLines, kind: "audio" },
    { href: "/studio/assets", label: "Kịch bản", icon: FileText, kind: "scripts" },
  ] },
  { label: "Giám sát", links: [
    { href: "/studio/monitor", label: "Hoạt động", icon: Activity },
    { href: "/studio/analytics", label: "Phân tích", icon: TrendingUp },
  ] },
  { label: "Hệ thống", links: [
    { href: "/studio/resources", label: "Chi phí & hạn mức", icon: Gauge },
    { href: "/studio/gpu", label: "GPU", icon: Cpu },
    { href: "/settings/ai", label: "Cài đặt AI", icon: Sparkles },
    { href: "/studio/workflow", label: "Cài đặt quy trình", icon: Settings2 },
  ] },
];

/** Mark the active Studio route and keep links usable during URL resolution. */
export function StudioNavigation({ pending = false }: { pending?: boolean }) {
  return pending ? <StudioLinks pathname="" assetKind="media" /> : <CurrentStudioLinks />;
}

function CurrentStudioLinks() {
  const pathname = usePathname();
  const kind = useSearchParams().get("kind");
  return <StudioLinks pathname={pathname} assetKind={kind ?? "media"} />;
}

type StudioLinksProps = { pathname: string; assetKind: string };

function StudioLinks({ pathname, assetKind }: StudioLinksProps) {
  const items = (
    <nav aria-label="Studio" className="flex flex-col gap-4">
      {STUDIO_GROUPS.map((group) => (
        <div key={group.label} className="shrink-0">
          <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[.12em] text-zinc-400">{group.label}</p>
          <div className="flex flex-col gap-0.5">
            {group.links.map(({ href, label, icon: Icon, kind }) => {
              const routeMatches = pathname === href || (href !== "/studio" && pathname.startsWith(`${href}/`));
              const active = routeMatches && (!kind || kind === assetKind);
              const link = kind && kind !== "media" ? `${href}?kind=${kind}` : href;
              return (
                <Link key={link} href={link} aria-label={label} title={label} aria-current={active ? "page" : undefined}
                  className={`flex min-h-10 shrink-0 lg:min-h-8 items-center gap-2 whitespace-nowrap rounded-md border px-2.5 py-1.5 text-[13px] font-medium transition-colors ${active
                    ? "border-white/10 bg-white/10 text-white"
                    : "border-transparent text-zinc-300 hover:border-white/10 hover:bg-white/5 hover:text-foreground"}`}>
                  <Icon size={NAV_ICON_SIZE} aria-hidden="true" className={active ? "text-accent-2" : undefined} />
                  <span>{label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
  return (
    <>
      <div className="hidden lg:block">{items}</div>
      <details key={pathname + assetKind} className="relative lg:hidden">
        <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-md border border-white/10 px-3 text-sm"><Menu size={16} /> Menu Studio <ChevronDown size={14} /></summary>
        <div className="absolute right-0 top-full z-30 mt-1 max-h-[65dvh] w-60 overflow-auto rounded-lg border border-zinc-700 bg-zinc-950 p-3 shadow-xl">{items}</div>
      </details>
    </>
  );
}