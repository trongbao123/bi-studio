import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PROVIDERS, type Route } from "@/lib/ai/routing";
import { Workforce } from "@/components/crew/workforce";
import { defaultWorkforceRun } from "@/components/crew/workforce-model";
import { WorkforceInspector } from "@/components/crew/workforce-inspector";
import { crewRoutes, readWorkforceOverrides, primaryRouteLabel } from "@/lib/crew/overrides";
import { workforceExecutionOverview } from "@/lib/crew/workforce-query";
import { DEPARTMENT_LABEL, isCrewRoleId, ROSTER } from "@/lib/crew/roster";

export const metadata: Metadata = { title: "Nhân sự AI" };

/** Danh sách vai của đoàn phim và hồ sơ được chọn trong URL. */
export default function CrewRosterPage({ searchParams }: PageProps<"/studio/crew">) {
  return (
    <div className="min-w-0 space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Nhân sự AI</h1>
          <p className="mt-0.5 text-xs text-muted">{ROSTER.length} vai trò · {Object.keys(DEPARTMENT_LABEL).length} phòng ban</p>
        </div>
        <Link href="/studio/tasks" className="rounded border border-border px-2.5 py-1.5 text-xs text-muted hover:text-foreground">Công việc</Link>
      </header>
      <Suspense fallback={<p className="text-sm text-muted">Đang tải danh sách…</p>}>
        <Roster searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Roster({ searchParams }: { searchParams: PageProps<"/studio/crew">["searchParams"] }) {
  await connection();
  const [{ runningByRole, weeklyByRole, longestRole, latestRunIdByRole, outcomeByRole, queuedByRole, runningTotal, blockedVideoCount, liveRuns, liveTruncated }, overrides, params] = await Promise.all([
    workforceExecutionOverview(),
    readWorkforceOverrides(),
    searchParams,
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
      latestRecordedRunId: latestRunIdByRole.get(id),
      queued: queuedByRole.get(id) ?? 0,
      failed7d: outcome?.failed7d ?? 0,
      issueRunId: latestOutcome === "returned" || latestOutcome === "failed" ? outcome?.id : undefined,
      issue: latestOutcome === "returned" || latestOutcome === "failed" ? latestOutcome : undefined,
      currentWorker: running?.model ?? null,
      currentJob: running && { id: running.id, videoId: running.videoId, title: running.title, summary: running.summary, startedAt: running.startedAt?.toISOString() ?? null },
      jobs7d: weekly?.jobs7d ?? 0,
      successes: weekly?.successes ?? 0,
      attempts: weekly?.attempts ?? 0,
      averageSeconds: weekly?.averageSeconds ?? null,
      bottleneck: longestRole === id,
    };
  });
  const explicitRole = typeof params.role === "string" && isCrewRoleId(params.role) ? params.role : undefined;
  const defaultRun = params.panel === "closed" || explicitRole ? undefined : defaultWorkforceRun(rows);
  const selectedRole = explicitRole ?? defaultRun?.roleId;
  const bottleneck = longestRole ? rows.find(({ id }) => id === longestRole) : undefined;
  const bottleneckSeconds = longestRole ? weeklyByRole.get(longestRole)?.totalSeconds : undefined;
  return (
    <Workforce rows={rows} runningTotal={runningTotal} blockedVideoCount={blockedVideoCount}
      bottleneck={bottleneck && bottleneckSeconds ? { role: bottleneck.id, title: bottleneck.title, seconds: bottleneckSeconds } : undefined}
      liveRuns={liveRuns} liveTruncated={liveTruncated}
      selectedRole={selectedRole} selectedRun={explicitRole ? params.run : defaultRun?.runId}
    >
      {selectedRole && <Suspense fallback={null}>
        <WorkforceInspector key={selectedRole} roleId={selectedRole} tab={explicitRole ? params.tab : "execution"}
          runId={explicitRole ? params.run : defaultRun?.runId} implicit={Boolean(defaultRun)} />
      </Suspense>}
    </Workforce>
  );
}

function fallbackRouteLabel(route: Route) {
  const provider = PROVIDERS.find(({ id }) => id === route.provider)?.label ?? route.provider;
  return route.model ? `${provider} · ${route.model}` : provider;
}
