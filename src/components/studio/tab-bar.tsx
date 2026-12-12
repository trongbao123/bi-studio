"use client";

import Link from "next/link";
import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { MAIN_TABS, activeTabKey } from "@/lib/studio/tab-bar";

const TAB_ICON_SIZE = 22;

/** Thanh tab cố định đáy trên điện thoại (< lg): 5 mục chính, chiều cao `--tabbar-h` (gồm vùng an toàn của iPhone). */
export function TabBar() {
  return <Suspense fallback={<TabBarLinks pathname="" />}><CurrentTabBar /></Suspense>;
}

function CurrentTabBar() {
  return <TabBarLinks pathname={usePathname() ?? ""} />;
}

function TabBarLinks({ pathname }: { pathname: string }) {
  const current = activeTabKey(pathname);
  return (
    <nav aria-label="Thanh tab" className="app-tabbar lg:hidden">
      {MAIN_TABS.map(({ key, href, label, icon: Icon }) => {
        const active = key === current;
        return (
          <Link key={key} href={href} aria-current={active ? "page" : undefined}
            className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-sm font-medium transition-colors ${active ? "text-white" : "text-zinc-400 active:text-white"}`}>
            <span className={`grid h-8 w-14 place-items-center rounded-full transition-colors ${active ? "bg-indigo-400/25 text-indigo-200" : ""}`}>
              <Icon size={TAB_ICON_SIZE} aria-hidden="true" />
            </span>
            <span className="max-w-full truncate leading-tight">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
