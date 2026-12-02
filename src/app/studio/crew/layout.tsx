import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { WorkforceConsole } from "@/components/crew/workforce-console";
import { StudioTelemetry } from "@/components/studio-telemetry";
import { roleById } from "@/lib/crew/roster";
import { ATTEMPT_STATE_LABELS } from "@/lib/studio/task-state";
import { loadWorkforceEvents, snapshotFingerprint } from "@/lib/studio/telemetry";

async function ActivityConsole() {
  await connection();
  const snapshot = await loadWorkforceEvents().catch(() => null);
  if (!snapshot) return <WorkforceConsole connection={<StudioTelemetry view="workforce" fingerprint="" />}><p role="alert">Không đọc được nhật ký. Kết nối sẽ tự thử lại.</p></WorkforceConsole>;
  const { events } = snapshot;
  return <WorkforceConsole connection={<StudioTelemetry view="workforce" fingerprint={snapshotFingerprint(snapshot)} />}>
    {events.length ? <ul>{events.map(event => {
      const at = event.finishedAt ?? event.startedAt;
      return <li key={event.id}>
        <time dateTime={at?.toISOString()}>{at?.toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) ?? "—"}</time>
        <span data-state={event.status}>{ATTEMPT_STATE_LABELS[event.status]}</span>
        <Link href={`/studio/crew?role=${event.role}&tab=logs&run=${event.id}`}>{roleById(event.role).title}</Link>
        <span>{event.summary || `Lượt #${event.id}`}</span>
      </li>;
    })}</ul> : <p>Chưa có lượt thực thi được ghi nhận.</p>}
  </WorkforceConsole>;
}
export default function CrewWorkspace({children}:{children:ReactNode}) {
  return <div className="workforce-center-shell">{children}<Suspense fallback={<p role="status">Đang tải nhật ký…</p>}><ActivityConsole /></Suspense></div>;
}
