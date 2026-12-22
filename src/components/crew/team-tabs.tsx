"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Mục của thanh tab đầu trang. */
type TabItem = {
  /** Đường dẫn đích. */
  href: string;
  /** Chữ hiển thị. */
  label: string;
  /** Tiền tố đường dẫn để tô đậm tab. */
  prefix: string;
};

/** Ba trang cùng nhóm AI: Đội AI, Theo dõi AI, Chuỗi AI. */
const TABS: readonly TabItem[] = [
  { href: "/studio/ai/team", label: "Đội AI", prefix: "/studio/ai/team" },
  { href: "/studio/ai/trace", label: "Theo dõi AI", prefix: "/studio/ai/trace" },
  { href: "/studio/ai", label: "Chuỗi AI theo việc", prefix: "/studio/ai" },
];

/**
 * Thanh tab đầu trang nhóm AI; tab dài nhất khớp đường dẫn hiện tại được tô đậm.
 * @returns thanh điều hướng
 */
export function TeamTabs() {
  const pathname = usePathname();
  const current = [...TABS].sort((a, b) => b.prefix.length - a.prefix.length).find((tab) => pathname === tab.prefix || pathname.startsWith(`${tab.prefix}/`));

  return (
    <nav aria-label="Nhóm AI" className="ag-pagebar">
      <div className="ag-tabs-top">
        {TABS.map((tab) => <Link key={tab.href} href={tab.href} aria-current={tab === current ? "page" : undefined}>{tab.label}</Link>)}
      </div>
    </nav>
  );
}
