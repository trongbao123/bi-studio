"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { StudioScope } from "@/lib/studio/telemetry";

type Props = StudioScope & { fingerprint: string };
type Connection = "connecting" | "open" | "offline";

const CONNECTION_LABELS: Record<Connection, string> = {
  connecting: "Đang kết nối cập nhật",
  open: "Đang nhận cập nhật",
  offline: "Mất cập nhật trực tiếp",
};

/** Refresh server-rendered Studio data only when its persisted snapshot changes. */
export function StudioTelemetry({ view, taskId, beforeJobId, fingerprint }: Props) {
  const router = useRouter();
  const [connection, setConnection] = useState<Connection>("connecting");
  const observedWorkforceRevision = useRef<string | null>(null);
  const observe = useEffectEvent((next: string) => {
    setConnection("open");
    if (view === "workforce") {
      // The first SSE observation fences independently streamed panels; refresh all of them after that read.
      if (observedWorkforceRevision.current !== next) {
        observedWorkforceRevision.current = next;
        router.refresh();
      }
    } else if (next !== fingerprint) router.refresh();
  });

  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const query = new URLSearchParams({ view });
    if (taskId !== undefined) query.set("task", String(taskId));
    if (beforeJobId !== undefined) query.set("before", String(beforeJobId));
    const updates = new EventSource(`/api/studio/updates?${query}`);
    updates.onopen = () => setConnection("open");
    updates.onerror = () => setConnection("offline");
    updates.addEventListener("unavailable", () => setConnection("offline"));
    updates.addEventListener("snapshot", (event: MessageEvent<string>) => {
      const next: unknown = JSON.parse(event.data);
      if (typeof next === "string") observe(next);
    });
    return () => updates.close();
  }, [beforeJobId, taskId, view]);

  return (
    <div className="flex items-center gap-2 text-xs text-muted">
      <span role="status">{CONNECTION_LABELS[connection]}</span>
      <button type="button" onClick={() => router.refresh()} className="rounded border border-border px-2 py-1">Làm mới</button>
    </div>
  );
}
