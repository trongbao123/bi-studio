"use client";

import Link from "next/link";
import { Suspense } from "react";
import { usePathname } from "next/navigation";

const CHANNEL_PAGES = [
  { href: "/studio/analytics", label: "Hiệu quả" },
  { href: "/trends", label: "Xu hướng" },
  { href: "/usage", label: "Chi phí AI" },
];

/** Chuyển giữa 3 trang của tab Kênh: ba nút to chia đều, tô trang đang xem. */
export function ChannelTabs() {
  return <Suspense fallback={<ChannelTabLinks pathname="" />}><CurrentChannelTabs /></Suspense>;
}

function CurrentChannelTabs() {
  return <ChannelTabLinks pathname={usePathname() ?? ""} />;
}

function ChannelTabLinks({ pathname }: { pathname: string }) {
  return (
    <nav aria-label="Các trang của kênh" className="grid grid-cols-3 gap-1 rounded-2xl bg-white/[.05] p-1">
      {CHANNEL_PAGES.map(({ href, label }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined}
            className={`flex min-h-11 items-center justify-center rounded-xl px-2 text-center text-base font-medium transition-colors ${active ? "bg-indigo-400/25 text-white" : "text-zinc-400 hover:text-zinc-100"}`}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
