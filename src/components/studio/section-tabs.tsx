"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { sectionOf, studioHref } from "@/lib/studio/navigation";

/**
 * Thanh tab của nhóm "Nâng cao"/"Phân tích" chứa trang hiện tại. Chỉ hiện ở chính trang tab
 * (không hiện ở trang chi tiết như /studio/edit/123) để màn dựng phim giữ trọn chiều cao.
 */
export function SectionTabs() {
  const pathname = usePathname();
  const section = sectionOf(pathname);
  if (!section || section.tabs.length < 2) return null;
  const current = section.tabs.find(tab => tab.path === pathname || (pathname === "/usage" && tab.path === "/studio/resources"));
  if (!current) return null;
  return <nav aria-label={section.label} className="section-tabs mb-5 flex gap-1 overflow-x-auto border-b border-white/10">
    {section.tabs.map(tab => {
      const active = tab === current;
      return <Link key={tab.path} href={studioHref(tab)} aria-current={active ? "page" : undefined}
        className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors ${active ? "border-indigo-300 text-white" : "border-transparent text-zinc-400 hover:text-zinc-100"}`}>
        {tab.label}
      </Link>;
    })}
  </nav>;
}
