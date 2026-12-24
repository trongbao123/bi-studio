"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

/**
 * Đọc lại trang sau khi chủ kênh vừa mở Chrome.
 * @returns nút kiểm lại
 */
export function RefreshButton() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const refresh = () => startTransition(() => router.refresh());

  return <button type="button" className="mon-btn mon-primary" disabled={isPending} onClick={refresh}>{isPending ? "Đang kiểm lại…" : "Tôi đã mở, kiểm lại"}</button>;
}
