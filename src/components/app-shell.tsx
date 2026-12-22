"use client";

import { Command, Search } from "lucide-react";
import Link from "next/link";
import { TabBar } from "@/components/studio/tab-bar";
import { usePathname, useSearchParams, useSelectedLayoutSegment } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { CommandPalette } from "@/components/command-palette";
import { StudioSidebar, StudioSidebarToggle, useStudioSidebar } from "@/components/crew/studio-sidebar";
import { StudioNavigation } from "@/components/crew/studio-nav";
import { ShellMode } from "@/components/enums/ShellMode.enum";
import { BrandMark } from "@/components/brand-mark";
import { FIND_LABEL, FIND_SHORTCUT, SIDE_ICON_SIZE } from "@/components/shell/constants/shell.constant";
import { AmbientToggle } from "@/components/shell/ambient-toggle";
import { SidebarAccountView } from "@/components/shell/sidebar-account";
import { isFullBleedRoute, isWorkbenchPath, VIDEO_TAB_PARAM } from "@/lib/studio/full-bleed-route";

/** Tên cũ của logo — giữ export để import cũ không gãy. */
export { BrandMark as Seal } from "@/components/brand-mark";

/** Đoạn đường dẫn của các trang Studio. */
const STUDIO_SEGMENT = "studio";

/** Dữ liệu cho khung làm việc. */
type AppShellProps = {
  /** Nội dung trang. */
  children: ReactNode;
  /** Trạng thái máy và cảnh báo trên thanh trên. */
  status?: ReactNode;
  /** Nút tạm dừng AI ở cuối menu. */
  pause?: ReactNode;
  /** Số việc cần chủ kênh cạnh mục Hôm nay. */
  todayBadge?: ReactNode;
  /** Bộ chọn kênh ở đầu menu trái. */
  channelSwitch?: ReactNode;
  /** Ô máy đang dựng ở chân menu trái. */
  machine?: ReactNode;
};

export function AppShell(props: AppShellProps) {
  return <Suspense fallback={<main role="status" className="p-4 text-sm text-muted">Đang mở không gian làm việc…</main>}>
    <RouteShell {...props} />
  </Suspense>;
}

function RouteShell(props: AppShellProps) {
  const segment = useSelectedLayoutSegment();
  const path = usePathname();
  if (segment === "about" || segment === "privacy" || segment === "login") {
    return <main id="main" data-shell-mode="public" className="relative z-10 min-h-dvh">{props.children}</main>;
  }

  const shellMode = segment === STUDIO_SEGMENT ? ShellMode.Studio : ShellMode.App;
  const workspace = <WorkspaceShell {...props} shellMode={shellMode} />;
  if (!isWorkbenchPath(path)) return workspace;

  return <Suspense fallback={workspace}><WorkbenchTabGate path={path} workspace={workspace}>{props.children}</WorkbenchTabGate></Suspense>;
}

/**
 * Chọn vỏ cho `/videos/<id>`: xưởng chiếm trọn màn hình, hoặc khung Studio khi mở tab Nâng cao/Đoàn phim.
 *
 * @remarks
 * Chỉ đường dẫn video mới đọc `?tab=` (cần `useSearchParams`) và nằm trong Suspense riêng, nên các trang tĩnh khác vẫn giữ static shell.
 *
 * @param props - Đường dẫn, khung Studio dựng sẵn và nội dung trang.
 * @returns Vỏ phù hợp.
 */
function WorkbenchTabGate({ path, workspace, children }: { path: string; workspace: ReactNode; children: ReactNode }) {
  const tab = useSearchParams().get(VIDEO_TAB_PARAM);
  if (isFullBleedRoute({ path, tab })) return <main id="main">{children}</main>;

  return workspace;
}

/**
 * Khung làm việc: thanh trên, menu trái và vùng nội dung nền đặc.
 * @param props - nội dung, các khối thanh trên và kiểu khung
 * @returns khung làm việc
 */
function WorkspaceShell({ children, status, todayBadge, pause, channelSwitch, machine, shellMode }: AppShellProps & { shellMode: ShellMode }) {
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
        <header className="app-chrome sticky top-0 z-20 border-b border-[#30333a] bg-[#111318] lg:hidden">
          <div className="flex h-[calc(var(--bar-h)-1px)] items-center gap-2 px-3 sm:gap-3 sm:px-4">
            <Link href="/" aria-label="BI-STUDIO · Về Xưởng" title="Về Xưởng" className="grid size-10 shrink-0 place-items-center rounded-lg focus-visible:outline-2 focus-visible:outline-cyan-400">
              <BrandMark size={32} />
            </Link>
            <div className="min-w-0 flex-1">{status}</div>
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
          <StudioSidebar collapsed={sidebar.collapsed} footer={<><Suspense fallback={null}>{machine}</Suspense>{pause}<div className="ui-foot-tools"><SidebarAccountView /><AmbientToggle /><StudioSidebarToggle {...sidebar} /></div></>}>
            <Suspense fallback={null}>{channelSwitch}</Suspense>
            <button type="button" onClick={openPalette} aria-label="Tìm nhanh và lệnh (Ctrl/⌘ K)" className="ui-find">
              <Search size={SIDE_ICON_SIZE} aria-hidden="true" />
              <span className="ui-find-label">{FIND_LABEL}</span>
              <kbd>{FIND_SHORTCUT}</kbd>
            </button>
            <Suspense fallback={<StudioNavigation pending />}><StudioNavigation todayBadge={todayBadge} /></Suspense>
          </StudioSidebar>
          <main id="main" className={shellMode === ShellMode.Studio ? "studio-shell-content" : "workspace-page"}>{children}</main>
        </div>
      </div>
      <TabBar />
      {palette && <CommandPalette onClose={() => setPalette(false)} />}
    </div>
  );
}
