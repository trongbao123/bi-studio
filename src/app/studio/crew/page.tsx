import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PROVIDERS, type Route } from "@/lib/ai/routing";
import { Workforce } from "@/components/crew/workforce";
import { WorkforceInspector } from "@/components/crew/workforce-inspector";
import { crewRoutes, loadCrewOverrides, primaryRouteLabel } from "@/lib/crew/overrides";
import { workforceExecutionOverview } from "@/lib/crew/workforce-query";
import { DEPARTMENT_LABEL, isCrewRoleId, ROSTER } from "@/lib/crew/roster";

export const metadata: Metadata = { title: "Nhân sự AI" };

/** Danh sách vai của đoàn phim và hồ sơ được chọn trong URL. */
export default function CrewRosterPage({ searchParams }: PageProps<"/studio/crew">) {
  return (
    <div className="min-w-0 space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
        <h1 className="text-lg font-semibold tracking-tight">Nhân sự AI</h1>
        <Link href="/studio/tasks" className="rounded border border-border px-2.5 py-1.5 text-xs text-muted hover:text-foreground">Công việc</Link>
      </header>
      <div className="flex min-w-0 flex-col items-stretch gap-4 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          <Suspense fallback={<p className="text-sm text-muted">Đang tải danh sách…</p>}>
            <Roster />
          </Suspense>
        </div>
        <Suspense fallback={null}>
          <SelectedRole searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}

async function Roster() {
  await connection();
  const [{ runningByRole, weeklyByRole, longestRole, outcomeByRole, queuedByRole, runningTotal, blockedVideoCount }, overrides] = await Promise.all([
    workforceExecutionOverview(),
    loadCrewOverrides(),
  ]);
  const rows = ROSTER.map(({ id, title, department }) => {
    const running = runningByRole.get(id);
    const weekly = weeklyByRole.get(id);
    const outcome = outcomeByRole.get(id);
    const latestOutcome = outcome?.status;
    const [, fallback] = crewRoutes(id, overrides);
    return {
      id,
      title,
      department,
      departmentLabel: DEPARTMENT_LABEL[department],
      primaryAi: crewRoutes(id, overrides).length ? primaryRouteLabel(id, overrides) : "Công cụ chuyên dụng",
      fallbackAi: fallback ? fallbackRouteLabel(fallback) : null,
      active: running !== undefined,
      queued: queuedByRole.get(id) ?? 0,
      failed7d: outcome?.failed7d ?? 0,
      issueRunId: latestOutcome === "returned" || latestOutcome === "failed" ? outcome?.id : undefined,
      issue: latestOutcome === "returned" || latestOutcome === "failed" ? latestOutcome : undefined,
      currentWorker: running?.model ?? null,
      currentJob: running && { id: running.id, videoId: running.videoId, title: running.title, summary: running.summary },
      jobs7d: weekly?.jobs7d ?? 0,
      successes: weekly?.successes ?? 0,
      attempts: weekly?.attempts ?? 0,
      averageSeconds: weekly?.averageSeconds ?? null,
      bottleneck: longestRole === id,
    };
  });
  return <Workforce rows={rows} runningTotal={runningTotal} blockedVideoCount={blockedVideoCount} />;
}

function fallbackRouteLabel(route: Route) {
  const provider = PROVIDERS.find(({ id }) => id === route.provider)?.label ?? route.provider;
  return route.model ? `${provider} · ${route.model}` : provider;
}

async function SelectedRole({ searchParams }: { searchParams: PageProps<"/studio/crew">["searchParams"] }) {
  const params = await searchParams;
  const { role, tab, run } = params;
  if (typeof role !== "string" || !isCrewRoleId(role)) return null;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string") query.set(key, value);
    else if (value) for (const item of value) query.append(key, item);
  }
  return <WorkforceInspector key={role} roleId={role} tab={tab} runId={run} query={query} />;
}
