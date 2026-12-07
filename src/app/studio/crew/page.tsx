import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { parseStudioTaskId } from "@/lib/studio/task-state";
import { CrewWorkflow } from "./crew-workflow";
import { PROVIDERS, type Route } from "@/lib/ai/routing";
import { Workforce } from "@/components/crew/workforce";
import { defaultWorkforceRun, opensWorkforceMatrix } from "@/components/crew/workforce-model";
import { WorkforceInspector } from "@/components/crew/workforce-inspector";
import { crewRoutes, readWorkforceOverrides, primaryRouteLabel } from "@/lib/crew/overrides";
import { workforceExecutionOverview } from "@/lib/crew/workforce-query";
import { DEPARTMENT_LABEL, isCrewRoleId, ROSTER, type CrewRoleId } from "@/lib/crew/roster";
import { OrgChart, type OrgRoleState } from "@/components/crew/org-chart";

export const metadata: Metadata = { title: "Đoàn phim AI" };

/** Danh sách vai của đoàn phim và hồ sơ được chọn trong URL. */
export default function CrewRosterPage({ searchParams }: PageProps<"/studio/crew">) {
  return <Suspense fallback={<p role="status" className="text-sm text-muted">Đang tải đoàn phim…</p>}>
    <CrewWorkspace searchParams={searchParams} />
  </Suspense>;
}

type CrewMode = "org" | "roles" | "flow";

/** Mặc định = sơ đồ tổ chức. `?video=` (link cũ từ trang video) hoặc `?view=flow` = sơ đồ chạy của 1 bản dựng. */
function crewMode(params: Record<string, string | string[] | undefined>): CrewMode {
  if (params.view === "flow" || (params.video !== undefined && params.view === undefined)) return "flow";
  return opensWorkforceMatrix(params) ? "roles" : "org";
}

const MODE_TEXT: Record<CrewMode, string> = {
  org: "Mỗi phòng nhận khâu nào, ai đang làm, ai đang kẹt.",
  roles: "Chi tiết từng nhân sự: lượt chạy, thời gian, lỗi.",
  flow: "Sơ đồ chạy của một bản dựng.",
};

async function CrewWorkspace({ searchParams }: Pick<PageProps<"/studio/crew">, "searchParams">) {
  const params = await searchParams;
  const mode = crewMode(params);
  const video = parseStudioTaskId(params.video);
  const invalidVideo = params.video !== undefined && video === undefined;
  const modes: { id: CrewMode; label: string; href: string }[] = [
    { id: "org", label: "Sơ đồ tổ chức", href: "/studio/crew" },
    { id: "roles", label: "Chi tiết nhân sự", href: "/studio/crew?view=roles" },
    { id: "flow", label: "Theo bản dựng", href: video ? `/studio/crew?view=flow&video=${video}` : "/studio/crew?view=flow" },
  ];
  return <section className="min-w-0 space-y-4">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold">Đoàn phim AI</h1>
        <p className="text-sm text-muted">{MODE_TEXT[mode]}</p>
      </div>
      <nav aria-label="Chế độ đoàn phim" className="flex gap-1 rounded-lg border border-white/10 p-1 text-sm">
        {modes.map((item) => <Link key={item.id} aria-current={item.id === mode ? "page" : undefined} className="rounded-md px-3 py-1.5 aria-[current=page]:bg-white/10" href={item.href}>{item.label}</Link>)}
      </nav>
    </header>
    {mode === "org" && <Suspense fallback={<p role="status" className="text-sm text-muted">Đang vẽ sơ đồ…</p>}><OrgView /></Suspense>}
    {mode === "roles" && <Roster searchParams={searchParams} />}
    {mode === "flow" && invalidVideo && (
      <div role="status" className="space-y-2 rounded-lg border border-border p-5">
        <p>Mã bản dựng không hợp lệ.</p>
        <Link href="/studio/crew?view=flow" className="text-xs text-gold hover:underline">Chọn bản dựng khác</Link>
      </div>
     )}
    {mode === "flow" && !invalidVideo && <CrewWorkflow videoId={video} />}
  </section>;
}

/** Sơ đồ tổ chức: trạng thái từng vai lấy từ cùng truy vấn với bảng nhân sự. */
async function OrgView() {
  await connection();
  const [{ runningByRole, outcomeByRole, queuedByRole, longestRole }, overrides] = await Promise.all([workforceExecutionOverview(), readWorkforceOverrides()]);
  const states = new Map<CrewRoleId, OrgRoleState>(ROSTER.map(({ id }) => {
    const running = runningByRole.get(id);
    const outcome = outcomeByRole.get(id);
    return [id, {
      ai: crewRoutes(id, overrides).length ? primaryRouteLabel(id, overrides) : "Công cụ chuyên dụng",
      running: running ? { videoId: running.videoId ?? null, title: running.title ?? null } : null,
      queued: queuedByRole.get(id) ?? 0,
      failed7d: outcome?.failed7d ?? 0,
      issue: outcome?.status === "returned" || outcome?.status === "failed",
      bottleneck: longestRole === id,
    }];
  }));
  return <OrgChart states={states} />;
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
  const defaultRun = params.view === "cards" || params.panel === "closed" || explicitRole ? undefined : defaultWorkforceRun(rows);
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
