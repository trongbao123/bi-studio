"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Nhịp tải lại số liệu trang theo dõi (ms). */
const REFRESH_MS = 10_000;

/**
 * Tải lại dữ liệu trang theo dõi viết web theo nhịp, không nháy trang.
 * @returns không vẽ gì
 */
export function WebWriterAutoRefresh(): null {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), REFRESH_MS);

    return () => clearInterval(timer);
  }, [router]);

  return null;
}
