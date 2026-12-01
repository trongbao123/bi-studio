"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** Quá ngưỡng này mà trang chưa về thì thanh tiến trình tự dừng ở mức chờ (không treo mãi nếu điều hướng bị huỷ). */
const GIVE_UP_MS = 12_000;
const WIPE_MS = 420;

/** Link nội bộ cùng origin sẽ đổi trang (bỏ qua mở tab mới, tải file, hash, cùng đường dẫn). */
function internalTarget(e: MouseEvent): string | null {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return null;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return null;
  return url.pathname;
}

/**
 * Hiệu ứng chuyển trang điện ảnh nhưng rẻ: thanh tiến trình có vệt sáng chạy ở mép trên + một dải sáng quét ngang khi trang mới vào.
 * Chỉ transform/opacity trên phần tử fixed riêng (không đụng khung nội dung), pointer-events: none → không chặn điều hướng.
 */
export function RouteTransition() {
  const pathname = usePathname();
  const [loading, setLoading] = useState(false);
  const [wipe, setWipe] = useState(0);
  const first = useRef(true);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!internalTarget(e)) return;
      setLoading(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setLoading(false), GIVE_UP_MS);
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => {
      document.removeEventListener("click", onClick, { capture: true });
      window.clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.clearTimeout(timer.current);
    setLoading(false);
    setWipe((n) => n + 1);
    const t = window.setTimeout(() => setWipe(0), WIPE_MS + 60);
    return () => window.clearTimeout(t);
  }, [pathname]);

  return (
    <div aria-hidden className="route-fx">
      <div className="route-bar" data-on={loading || undefined} />
      {wipe > 0 && <div key={wipe} className="route-wipe" />}
    </div>
  );
}
