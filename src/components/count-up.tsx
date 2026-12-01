"use client";

import { useEffect, useRef, useState } from "react";

const DURATION_MS = 900;

/** Số đếm từ 0 lên `value` khi hiện ra (easeOutCubic); đổi `value` thì chạy tiếp từ số đang hiện. Server render ngay số thật; giảm chuyển động thì đứng yên. */
export function CountUp({ value, className = "" }: { value: number; className?: string }) {
  const [shown, setShown] = useState(value);
  const current = useRef<number | null>(null);

  useEffect(() => {
    const instant = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const from = current.current ?? 0;
    const t0 = performance.now();
    const raf = { id: 0 };
    const step = (now: number) => {
      const k = instant ? 1 : Math.min(1, (now - t0) / DURATION_MS);
      current.current = Math.round(from + (value - from) * (1 - (1 - k) ** 3));
      setShown(current.current);
      if (k < 1) raf.id = requestAnimationFrame(step);
    };
    raf.id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.id);
  }, [value]);

  return <span className={`tabular-nums ${className}`}>{shown.toLocaleString("vi-VN")}</span>;
}
