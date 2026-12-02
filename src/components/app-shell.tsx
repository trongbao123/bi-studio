"use client";

import { ArrowLeft, Command, Ellipsis, LogOut, Plus, Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams, useSelectedLayoutSegment } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { logoutAction } from "@/app/login/actions";
import { WorkspaceBackLink } from "@/components/workspace-back-link";
import { BrandMark } from "@/components/brand-mark";
import { CommandPalette } from "@/components/command-palette";
import { crumbsOf, NAV, TAB_HREFS } from "@/lib/nav";

/** Tên cũ của logo — giữ export để import cũ không gãy. */
export { BrandMark as Seal };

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

/** Thanh rail dọc bên trái (máy tính): chỉ icon, nhãn hiện khi rê / focus. */
function Rail() {
  return (
    <aside data-global-rail className="app-chrome fixed inset-y-0 left-0 z-20 hidden w-[var(--rail-w)] flex-col items-center gap-2 border-r border-border bg-[rgba(8,9,15,0.55)] py-4 backdrop-blur-xl lg:flex">
      <Link href="/" aria-label="Bi-Studio — về Xưởng truyện" className="mb-3 rounded-xl transition-transform duration-200 hover:scale-105">
        <BrandMark size={40} />
      </Link>
      <PathAware
        render={(path) => (
          <nav aria-label="Điều hướng chính" className="flex flex-col items-center gap-1.5">
            {NAV.map(({ href, label, short, icon: Icon, match }) => {
              const on = match(path);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={on ? "page" : undefined}
                  title={label}
                  className={`group relative flex h-[52px] w-[56px] flex-col items-center justify-center gap-0.5 rounded-xl transition-colors duration-150 ${
                    on ? "bg-accent/25 text-white" : "text-muted hover:bg-white/[.07] hover:text-foreground"
                  }`}
                  style={on ? { boxShadow: "inset 0 0 0 1px rgba(124,92,255,.5), 0 0 22px rgba(124,92,255,.28)" } : undefined}
                >
                  {on && <span aria-hidden className="absolute -left-[10px] h-6 w-1 rounded-r-full bg-accent-2 shadow-[0_0_12px_var(--accent-2)]" />}
                  <Icon size={20} strokeWidth={1.8} className={on ? "text-accent-2" : ""} />
                  <span className="text-[10px] font-medium leading-none">{short}</span>
                </Link>
              );
            })}
          </nav>
        )}
      />
      <div className="mt-auto flex flex-col items-center gap-2">
        <Link href="/series/new" aria-label="Truyện mới" title="Truyện mới" className="btn-primary grid h-11 w-11 place-items-center !p-0">
          <Plus size={20} strokeWidth={2.4} />
        </Link>
        <form action={logoutAction}>
          <button type="submit" aria-label="Đăng xuất" title="Đăng xuất" className="icon-btn">
            <LogOut size={18} />
          </button>
        </form>
      </div>
    </aside>
  );
}

/** Thanh tab dưới (điện thoại): 4 mục chính + "Thêm" mở ngăn kéo; nút giữa là việc chính — tạo truyện. */
function TabBar({ onMore }: { onMore: () => void }) {
  const tabs = NAV.filter((n) => TAB_HREFS.includes(n.href));
  const left = tabs.slice(0, 2);
  const right = tabs.slice(2);
  return (
    <PathAware
      render={(path) => {
        const item = ({ href, short, icon: Icon, match }: (typeof NAV)[number]) => {
          const on = match(path);
          return (
            <Link
              key={href}
              href={href}
              aria-current={on ? "page" : undefined}
              className={`flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium ${on ? "text-white" : "text-muted"}`}
            >
              <Icon size={21} strokeWidth={1.8} className={on ? "text-accent-2" : ""} />
              {short}
            </Link>
          );
        };
        return (
          <nav
            data-global-tabs aria-label="Điều hướng"
            className="app-chrome glass-strong fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 flex items-center rounded-2xl px-2 py-1.5 lg:hidden"
          >
            {left.map(item)}
            <Link href="/series/new" aria-label="Truyện mới" className="btn-primary mx-1 grid h-12 w-12 shrink-0 place-items-center !rounded-2xl !p-0">
              <Plus size={24} strokeWidth={2.4} />
            </Link>
            {right.map(item)}
            <button type="button" onClick={onMore} className="flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted">
              <Ellipsis size={21} strokeWidth={1.8} />
              Thêm
            </button>
          </nav>
        );
      }}
    />
  );
}

/** Ngăn kéo "Thêm" trên điện thoại: các mục còn lại + đăng xuất. */
function MoreSheet({ onClose, channelSwitch }: { onClose: () => void; channelSwitch?: ReactNode }) {
  const rest = NAV.filter((n) => !TAB_HREFS.includes(n.href));
  return (
    <div className="global-more-sheet fixed inset-0 z-[55] lg:hidden" role="dialog" aria-modal="true" aria-label="Thêm">
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div className="pop-in glass-strong absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] space-y-4 rounded-3xl p-4">
        <div className="flex items-center justify-between">
          <b className="text-sm">Thêm</b>
          <button type="button" onClick={onClose} aria-label="Đóng" className="icon-btn !h-9 !w-9">
            <X size={18} />
          </button>
        </div>
        {channelSwitch}
        <ul className="grid grid-cols-3 gap-2">
          {rest.map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link href={href} onClick={onClose} className="flex flex-col items-center gap-2 rounded-2xl border border-border bg-white/[.03] px-2 py-4 text-center text-xs font-medium">
                <Icon size={22} strokeWidth={1.7} className="text-accent-2" />
                {label}
              </Link>
            </li>
          ))}
        </ul>
        <form action={logoutAction}>
          <button type="submit" className="btn-secondary flex w-full items-center justify-center gap-2">
            <LogOut size={16} /> Đăng xuất
          </button>
        </form>
      </div>
    </div>
  );
}

function Breadcrumb() {
  return <Suspense fallback={null}><CurrentBreadcrumb /></Suspense>;
}

function CurrentBreadcrumb() {
  const path = usePathname();
  const search = useSearchParams();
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

type AppShellProps = { children: ReactNode; status?: ReactNode; channelSwitch?: ReactNode };

/**
 * Khung app v3: rail icon bên trái + thanh kính nổi phía trên (breadcrumb · kênh · trạng thái pipeline · ⌘K) + tab dưới trên điện thoại.
 * Lớp z-10 nằm trên nền 3D; chỉ dùng mặt kính trong suốt. Màn flow video tự phủ toàn màn hình (z-30).
 * `channelSwitch`: bộ chọn kênh (server component trong Suspense). `status`: pill trạng thái realtime.
 */
export function AppShell(props: AppShellProps) {
  return <Suspense fallback={<main role="status" className="p-4 text-sm text-muted">Đang mở không gian làm việc…</main>}>
    <RouteShell {...props} />
  </Suspense>;
}

function RouteShell({ children, status, channelSwitch }: AppShellProps) {
  const segment = useSelectedLayoutSegment();
  let shellMode = "app";
  if (segment === "studio") shellMode = "studio";
  if (segment === "about" || segment === "privacy" || segment === "login") shellMode = "public";
  const [more, setMore] = useState(false);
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
      <Rail />
      <div className="shell-pad lg:pl-[var(--rail-w)]">
        <header className="app-chrome sticky top-0 z-20 px-3 pt-3 sm:px-5 lg:px-8">
          <div className="glass-strong mx-auto flex h-[var(--bar-h)] max-w-[1480px] items-center gap-2 rounded-2xl px-3 sm:gap-3 sm:px-4">
            <Link href="/" aria-label="Về Xưởng truyện" className="shrink-0 lg:hidden">
              <BrandMark size={30} />
            </Link>
            <div className="flex min-w-0 shrink-0 items-center gap-2 sm:max-w-[34%]">
              {segment === "studio" && <PathAware render={path => {
                if (!path || /^\/studio\/(edit|pipeline)\/[^/]+/.test(path)) return null;
                return <WorkspaceBackLink fallbackHref={path === "/studio" ? "/" : "/studio"} className="icon-btn" aria-label="Quay lại"><ArrowLeft size={16} /></WorkspaceBackLink>;
              }} />}
              <Breadcrumb />
            </div>
            <div className="min-w-0 flex-1">{status}</div>
            <div className="hidden shrink-0 md:block">{channelSwitch}</div>
            <button type="button" className="studio-app-options hidden" onClick={() => setMore(true)} aria-label="Kênh và tài khoản">
              <Ellipsis size={19} />
            </button>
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
        <main id="main" className="shell-main pb-tabbar mx-auto w-full max-w-[1480px] px-4 pt-7 sm:px-8 lg:px-10 lg:pt-9">
          {children}
        </main>
      </div>
      <TabBar onMore={() => setMore(true)} />
      {more && <MoreSheet onClose={() => setMore(false)} channelSwitch={channelSwitch} />}
      {palette && <CommandPalette onClose={() => setPalette(false)} />}
    </div>
  );
}
