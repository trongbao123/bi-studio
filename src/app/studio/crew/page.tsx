import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { Workforce } from "@/components/crew/workforce";
import { WorkforceInspector } from "@/components/crew/workforce-inspector";
import { PageHeader } from "@/components/page-header";
import { crewRoutes, loadCrewOverrides, primaryRouteLabel } from "@/lib/crew/overrides";
import { workforceExecutionOverview } from "@/lib/crew/workforce-query";
import { DEPARTMENT_LABEL, isCrewRoleId, ROSTER } from "@/lib/crew/roster";

export const metadata: Metadata = { title: "Nhân sự AI" };

/** Danh sách vai của đoàn phim và hồ sơ được chọn trong URL. */
export default function CrewRosterPage({ searchParams }: PageProps<"/studio/crew">) {
  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        eyebrow="Đoàn phim"
        title="Nhân sự AI"
        actions={
          <>
            <Link href="/studio" className="btn-secondary"><ArrowLeft className="size-4" aria-hidden="true" /> Đoàn phim</Link>
            <Link href="/videos?loc=running" className="btn-secondary">Tiến trình video</Link>
          </>
        }
      />
      <div className="flex min-w-0 flex-col items-stretch gap-4 xl:flex-row xl:items-start">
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
  const [{ runningByRole, weeklyByRole, longestRole, outcomeByRole }, overrides] = await Promise.all([
    workforceExecutionOverview(),
    loadCrewOverrides(),
  ]);
  const rows = ROSTER.map(({ id, title, department }) => {
    const running = runningByRole.get(id);
    const weekly = weeklyByRole.get(id);
    const latestOutcome = outcomeByRole.get(id);
    return {
      id,
      title,
      department,
      departmentLabel: DEPARTMENT_LABEL[department],
      primaryAi: crewRoutes(id, overrides).length ? primaryRouteLabel(id, overrides) : "Công cụ chuyên dụng",
      active: running !== undefined,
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
  return <Workforce rows={rows} />;
}

async function SelectedRole({ searchParams }: { searchParams: PageProps<"/studio/crew">["searchParams"] }) {
  const { role, tab, run } = await searchParams;
  if (typeof role !== "string" || !isCrewRoleId(role)) return null;
  return <WorkforceInspector key={role} roleId={role} tab={tab} runId={run} />;
}
