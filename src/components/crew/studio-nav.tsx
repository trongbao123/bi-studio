"use client";

import { Activity, Archive, ClipboardCheck, Clapperboard, Cpu, GitFork, LayoutDashboard, ListTodo, NotebookPen, Settings2, TrendingUp, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const WORKSPACE_LINKS = [
  { href: "/studio", label: "Tổng quan", icon: LayoutDashboard },
  { href: "/series", label: "Dự án", icon: Clapperboard },
  { href: "/studio/pipeline", label: "Dây chuyền", icon: GitFork },
  { href: "/studio/tasks", label: "Công việc", icon: ListTodo },
  { href: "/studio/monitor", label: "Giám sát", icon: Activity },
  { href: "/studio/approvals", label: "Chờ duyệt", icon: ClipboardCheck },
  { href: "/studio/assets", label: "Thư viện", icon: Archive },
  { href: "/studio/crew", label: "Nhân sự AI", icon: Users },
  { href: "/studio/resources", label: "GPU & hạn mức", icon: Cpu },
  { href: "/studio/analytics", label: "Phân tích", icon: TrendingUp },
  { href: "/studio/lessons", label: "Kinh nghiệm", icon: NotebookPen },
  { href: "/studio/workflow", label: "Quy trình", icon: Settings2 },
];

/** Mark the active Studio route and keep links usable during URL resolution. */
export function StudioNavigation({ pending = false }: { pending?: boolean }) {
  return pending ? <StudioLinks pathname="" /> : <CurrentStudioLinks />;
}

function CurrentStudioLinks() {
  return <StudioLinks pathname={usePathname()} />;
}

function StudioLinks({ pathname }: { pathname: string }) {
  return (
    <nav aria-label="Studio" className="flex gap-1 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
      {WORKSPACE_LINKS.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || (href !== "/studio" && pathname.startsWith(`${href}/`));
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-10 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors ${active
              ? "border-accent/35 bg-accent/15 text-foreground"
              : "border-transparent text-muted hover:border-white/10 hover:bg-white/5 hover:text-foreground"}`}
          >
            <Icon size={15} aria-hidden="true" className={active ? "text-accent-2" : undefined} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
