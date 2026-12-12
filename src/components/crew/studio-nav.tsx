"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { MAIN_TABS, activeTabKey, type MainTab, type TabLink } from "@/lib/studio/tab-bar";

/** Menu trái trên máy tính: 5 nhóm như thanh tab đáy, mục con hiện dưới nhóm đang mở. */
export function StudioNavigation({ pending = false }: { pending?: boolean }) {
  return pending ? <StudioLinks pathname="" /> : <CurrentStudioLinks />;
}

function CurrentStudioLinks() {
  return <StudioLinks pathname={usePathname()} />;
}

function StudioLinks({ pathname }: { pathname: string }) {
  const current = activeTabKey(pathname);
  return (
    <nav aria-label="Điều hướng chính" className="workspace-menu">
      {MAIN_TABS.map(tab => <TabGroup key={tab.key} tab={tab} active={tab.key === current} pathname={pathname} />)}
    </nav>
  );
}

function TabGroup({ tab, active, pathname }: { tab: MainTab; active: boolean; pathname: string }) {
  const { icon: Icon, label, href, children } = tab;
  const childCurrent = children.some(child => isChildCurrent(child, pathname));
  return (
    <div className="grid gap-0.5">
      <Link href={href} aria-label={label} title={label} aria-current={active && !childCurrent ? "page" : undefined}
        className={`flex min-h-10 items-center gap-2.5 rounded-md border px-2.5 py-1.5 text-[15px] font-semibold transition-colors lg:[[data-collapsed=true]_&]:justify-center lg:[[data-collapsed=true]_&]:px-0
          ${active ? "border-indigo-300/20 bg-indigo-400/15 text-white" : "border-transparent text-zinc-300 hover:border-white/10 hover:bg-white/5 hover:text-foreground"}`}>
        <Icon aria-hidden="true" className="size-[18px] shrink-0 text-indigo-300" />
        <span>{label}</span><LinkPending />
      </Link>
      {active && children.length > 0 && (
        <div className="grid gap-0.5 pb-1 lg:[[data-collapsed=true]_&]:hidden">
          {children.map(child => <ChildLink key={child.href} child={child} pathname={pathname} />)}
        </div>
      )}
    </div>
  );
}

function isChildCurrent(child: TabLink, pathname: string): boolean {
  return !child.href.includes("?") && child.href !== "/studio" && (pathname === child.href || pathname.startsWith(`${child.href}/`));
}

function ChildLink({ child, pathname }: { child: TabLink; pathname: string }) {
  const here = isChildCurrent(child, pathname);
  return (
    <Link href={child.href} aria-current={here ? "page" : undefined}
      className={`flex min-h-9 items-center rounded-md py-1.5 pl-9 pr-2.5 text-[14px] transition-colors ${here ? "bg-white/[.07] font-medium text-white" : "text-zinc-400 hover:bg-white/5 hover:text-foreground"}`}>
      <span>{child.label}</span><LinkPending />
    </Link>
  );
}

function LinkPending() {
  const { pending } = useLinkStatus();
  return pending && <span role="status" aria-label="Đang mở" className="ml-auto size-3 shrink-0 rounded-full border border-current border-r-transparent text-cyan-300 motion-safe:animate-spin" />;
}
