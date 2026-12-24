import { connection } from "next/server";
import { Suspense } from "react";
import { StudioTelemetry } from "@/components/studio-telemetry";
import { cachedLimits } from "@/lib/cached";
import type { CliStatus } from "@/lib/ai/cli-status";
import { clockVn } from "@/lib/home-schedule";
import { buildMonitorBoard } from "@/lib/studio/monitor/build-monitor-board";
import { buildSourceLines } from "@/lib/studio/monitor/build-source-lines";
import { loadMonitorFacts, loadMonitorRevision } from "@/lib/studio/monitor/facts-query";
import { snapshotFingerprint } from "@/lib/studio/telemetry";
import { BoardView } from "./board-view";
import { MonitorHead } from "./monitor-head";
import { MonitorSkeleton, SourcesSkeleton } from "./monitor-skeleton";
import { SourcesView } from "./sources-view";
import "./monitor.css";

async function Sources({ cli }: Readonly<{ cli: CliStatus }>) {
  const limits = await cachedLimits();
  const lines = buildSourceLines({ limits, cli, now: new Date() });

  return <SourcesView lines={lines} />;
}

async function MonitorContent() {
  await connection();
  const now = new Date();
  const revision = await loadMonitorRevision(now);
  const facts = await loadMonitorFacts(now);
  const board = buildMonitorBoard({ facts, now });

  return (
    <div className="mon">
      <MonitorHead stamp={`Đọc lúc ${clockVn(now)}`}><StudioTelemetry view="monitor" fingerprint={snapshotFingerprint(revision)} /></MonitorHead>
      <BoardView board={board} now={now} sources={<Suspense fallback={<SourcesSkeleton />}><Sources cli={facts.cli} /></Suspense>} />
    </div>
  );
}

/**
 * Trang Tình trạng: máy ổn không, video ở chặng nào, cái gì hỏng thật, Chrome và nguồn AI ra sao.
 * @returns khung tĩnh, nội dung đọc sau
 */
export default function MonitorPage() {
  return <Suspense fallback={<MonitorSkeleton />}><MonitorContent /></Suspense>;
}
