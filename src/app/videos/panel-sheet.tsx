"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

const MOBILE_QUERY = "(max-width: 1023px)";
const DESKTOP_CLASS = "lg:sticky lg:top-[calc(var(--bar-h,56px)+12px)] lg:block";
const SHEET_OPEN_CLASS = "max-lg:fixed max-lg:inset-x-0 max-lg:top-0 max-lg:bottom-[var(--tabbar-h)] max-lg:z-50 max-lg:flex max-lg:flex-col max-lg:bg-background max-lg:pt-[env(safe-area-inset-top)]";

/**
 * Vỏ panel chi tiết video: từ lg trở lên là cột phải như cũ; dưới lg là tờ phủ toàn màn hình, chỉ hiện khi URL có `?v=`
 * (chủ kênh đã chạm một video) và đóng được bằng nút X hoặc phím Esc — Esc/`closeHref` bỏ `v` khỏi URL.
 */
export function PanelSheet({ open, closeHref, children }: { open: boolean; closeHref: string; children: React.ReactNode }) {
  const router = useRouter();
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && window.matchMedia(MOBILE_QUERY).matches) router.replace(closeHref, { scroll: false });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, closeHref, router]);

  return (
    <aside aria-label="Chi tiết video" className={`${DESKTOP_CLASS} ${open ? SHEET_OPEN_CLASS : "max-lg:hidden"}`}>
      <div className="flex items-center gap-1 border-b border-border px-2 py-1 lg:hidden">
        <Link href={closeHref} scroll={false} className="flex min-h-12 items-center gap-2 rounded-xl px-3 text-base font-semibold active:bg-white/10" aria-label="Quay lại danh sách video">
          <ArrowLeft className="size-5" aria-hidden="true" /> Danh sách
        </Link>
      </div>
      <div className="max-lg:min-h-0 max-lg:flex-1 max-lg:overflow-y-auto max-lg:overscroll-contain">{children}</div>
    </aside>
  );
}

/** Nút nhảy player của panel tới giây `at` của bản xuất — lỗi QC tính theo mốc thời gian của chính bản xuất đó. */
export function QcJumpButton({ at, children }: { at: number; children: React.ReactNode }) {
  const jump = () => {
    const player = document.querySelector<HTMLVideoElement>("video[data-qc-player]");
    if (!player) return;
    player.currentTime = at;
    player.scrollIntoView({ block: "center", behavior: "smooth" });
    void player.play().catch(() => undefined);
  };
  return (
    <button type="button" onClick={jump} className="flex w-full items-start gap-2 rounded-md px-1 py-2.5 text-left hover:bg-white/5 max-lg:min-h-12">
      {children}
    </button>
  );
}
