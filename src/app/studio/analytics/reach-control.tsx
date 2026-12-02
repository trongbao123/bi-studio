"use client";

import { useActionState } from "react";
import { requestReachReports } from "./reach-action";

export function ReachControl({ channel }: { channel: string }) {
  const [message, action, pending] = useActionState(() => requestReachReports(channel), "");
  return <form action={action} className="space-y-1">
    <button className="rounded border border-border px-2 py-1 text-sm" disabled={pending}>{pending ? "Đang kiểm tra…" : "Kiểm tra / bật báo cáo ngày"}</button>
    {message && <p role="status">{message}</p>}
  </form>;
}
