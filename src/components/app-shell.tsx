"use client";

import { ArrowLeft, Command, LogOut, Plus, Search } from "lucide-react";
import Link from "next/link";
import { SectionTabs } from "@/components/studio/section-tabs";
import { usePathname, useSearchParams, useSelectedLayoutSegment } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { logoutAction } from "@/app/login/actions";
import { WorkspaceBackLink } from "@/components/workspace-back-link";
import { CommandPalette } from "@/components/command-palette";
import { StudioSidebar, StudioSidebarToggle, useStudioSidebar } from "@/components/crew/studio-sidebar";
import { StudioNavigation } from "@/components/crew/studio-nav";
import { BrandMark } from "@/components/brand-mark";
import { crumbsOf } from "@/lib/nav";

/** Tên cũ của logo — giữ export để import cũ không gãy. */
export { BrandMark as Seal } from "@/components/brand-mark";

function WithPath({ render }: { render: (path: string) => ReactNode }) {
  return render(usePathname());
}

/** Đường dẫn hiện tại là dữ liệu URL → phải nằm trong Suspense (cacheComponents); lúc chờ vẽ bản không tô mục nào. */
function PathAware({ render }: { render: (path: string) => ReactNode }) {
  return (
    <Suspense fallback={render("")}>
      <WithPath render={render} />
    </Suspense>
  );
}

function Breadcrumb() {
  return <Suspense fallback={null}><CurrentBreadcrumb /></Suspense>;
}

function CurrentBreadcrumb() {
  const path = usePathname();
  const search = useSearchParams();
  if (path === "/") return null;
  const crumbs = crumbsOf(path, search.get("kind"));
  return (
    <nav aria-label="Vị trí" className="flex min-w-0 items-center gap-1.5 text-sm">
      {crumbs.map((c, i) => (
        <span key={c} className={`flex min-w-0 items-center gap-1.5 ${i < crumbs.length - 1 ? "hidden text-muted sm:flex" : "font-semibold"}`}>
          {i > 0 && <span className="text-muted/50">/</span>}
          <span className="truncate">{c}</span>
        </span>
      ))}
    </nav>
  );
}

type AppShellProps = { children: ReactNode; status?: ReactNode; pause?: ReactNode; channelSwitch?: ReactNode };

export function AppShell(props: AppShellProps) {
  return <Suspense fallback={<main role="status" className="p-4 text-sm text-muted">Đang mở không gian làm việc…</main>}>
    <RouteShell {...props} />
  </Suspense>;
}

function RouteShell(props: AppShellProps) {
  const segment = useSelectedLayoutSegment();
  if (segment === "about" || segment === "privacy" || segment === "login") {
    return <main id="main" data-shell-mode="public" className="relative z-10 min-h-dvh">{props.children}</main>;
  }
  return <WorkspaceShell {...props} shellMode={segment === "studio" ? "studio" : "app"} />;
}

function WorkspaceShell({ children, status, channelSwitch, pause, shellMode }: AppShellProps & { shellMode: "app" | "studio" }) {
  const sidebar = useStudioSidebar();
  const [palette, setPalette] = useState(false);
  const openPalette = useCallback(() => setPalette(true), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div data-shell-mode={shellMode} className="relative z-10 min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-lg focus:bg-surface-3 focus:px-3 focus:py-2">
        Bỏ qua điều hướng
      </a>
      <div className="shell-pad">
        <header className="app-chrome sticky top-0 z-20 border-b border-[#30333a] bg-[#111318]">
          <div className="flex h-[calc(var(--bar-h)-1px)] items-center gap-2 px-3 sm:gap-3 sm:px-4">
            <Link href="/" aria-label="BI-STUDIO · Về Xưởng" title="Về Xưởng" className="grid size-10 shrink-0 place-items-center rounded-lg focus-visible:outline-2 focus-visible:outline-cyan-400">
              <BrandMark size={32} />
            </Link>
            <StudioSidebarToggle {...sidebar} />
            <div className="flex min-w-0 items-center gap-2 empty:hidden sm:max-w-[24%]">
              {shellMode === "studio" && <PathAware render={path => {
                if (!path || /^\/studio\/(edit|pipeline)\/[^/]+/.test(path)) return null;
                return <WorkspaceBackLink fallbackHref={path === "/studio" ? "/" : "/studio"} className="icon-btn" aria-label="Quay lại"><ArrowLeft size={16} /></WorkspaceBackLink>;
              }} />}
              <Breadcrumb />
            </div>
            <div className="min-w-0 flex-1">{status}</div>
            <div className="hidden shrink-0 border-l border-border pl-3 md:block">{channelSwitch}</div>
            <button
              type="button"
              onClick={openPalette}
              aria-label="Tìm nhanh và lệnh (Ctrl/⌘ K)"
              className="flex h-10 shrink-0 items-center gap-2 rounded-xl bg-white/[.05] px-3 text-sm text-muted transition-colors hover:bg-white/[.09] hover:text-foreground"
            >
              <Search size={16} />
              <span className="hidden lg:inline">Tìm nhanh</span>
              <kbd className="hidden items-center gap-0.5 rounded-md bg-white/[.07] px-1.5 py-0.5 text-[11px] lg:inline-flex">
                <Command size={10} /> K
              </kbd>
            </button>
          </div>
        </header>
          <div className="studio-shell-workspace">
            <StudioSidebar collapsed={sidebar.collapsed} pause={shellMode === "studio" ? pause : null}>
              <Suspense fallback={<StudioNavigation pending />}><StudioNavigation /></Suspense>
              <div className="workspace-account">
                <div className="md:hidden">{channelSwitch}</div>
                <Link href="/series/new" aria-label="Truyện mới"><Plus size={16} /><span>Truyện mới</span></Link>
                <form action={logoutAction}><button type="submit" aria-label="Đăng xuất"><LogOut size={16} /><span>Đăng xuất</span></button></form>
              </div>
            </StudioSidebar>
            <main id="main" className={shellMode === "studio" ? "studio-shell-content" : "workspace-page"}><SectionTabs />{children}</main>
          </div>
      </div>
      {palette && <CommandPalette onClose={() => setPalette(false)} />}
    </div>
  );
}
