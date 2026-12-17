import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { WriteProgressPanel } from "@/components/write-progress-panel";
import { PageHeader } from "@/components/ui/page-header";
import { parseStudioTaskId } from "@/lib/studio/task-state";
import { describeJobChain, loadJobOverrides } from "@/lib/ai/job-routing";
import { workforceExecutionOverview } from "@/lib/crew/workforce-query";
import { recentCrewActivity } from "@/lib/crew/queries";
import { isCrewRoleId, ROSTER } from "@/lib/crew/roster";
import { OrgChart, type OrgRole, type OrgRoleState } from "@/components/crew/org-chart";

export const metadata: Metadata = { title: "Đoàn phim AI" };

/** Danh sách vai của đoàn phim và hồ sơ được chọn trong URL. */
export default function CrewRosterPage({ searchParams }: PageProps<"/studio/crew">) {
  return <Suspense fallback={<p role="status" className="text-base text-muted">Đang tải đoàn phim…</p>}>
    <CrewWorkspace searchParams={searchParams} />
  </Suspense>;
}

/**
 * Chỉ còn sơ đồ tổ chức. Link cũ: `?role=` → hồ sơ vai; `?video=`/`?view=flow` → trang video (sơ đồ chạy
 * của bản dựng nằm ở đó); `?view=roles` (bảng nhân sự cũ) → sơ đồ.
 */
async function CrewWorkspace({ searchParams }: Pick<PageProps<"/studio/crew">, "searchParams">) {
  const params = await searchParams;
  if (typeof params.role === "string" && isCrewRoleId(params.role)) redirect(`/studio/crew/${params.role}`);
  const video = parseStudioTaskId(params.video);
  if (video !== undefined) redirect(`/videos/${video}`);
  if (params.view === "flow") redirect("/videos");

  return <section className="page-wrap space-y-4">
    <PageHeader title="Đoàn phim AI" backHref="/studio" />
    <WriteProgressPanel />
    <p className="text-base text-muted">Mỗi phòng nhận khâu nào, ai đang làm, ai đang kẹt — bấm một vai để xem hồ sơ và lượt chạy.</p>
    <Suspense fallback={<p role="status" className="text-base text-muted">Đang tải danh sách vai…</p>}><OrgView /></Suspense>
  </section>;
}

/** Sơ đồ tổ chức: trạng thái từng vai lấy từ cùng truy vấn với bảng nhân sự. */
async function OrgView() {
  await connection();
  const [{ runningByRole, outcomeByRole, queuedByRole, longestRole }, jobOverrides, activity] = await Promise.all([workforceExecutionOverview(), loadJobOverrides(true), recentCrewActivity()]);
  const states: Record<string, OrgRoleState> = Object.fromEntries(ROSTER.map(({ id, jobs }) => {
    const running = runningByRole.get(id);
    const outcome = outcomeByRole.get(id);
    return [id, {
      ai: jobs[0] ? describeJobChain(jobs[0], jobOverrides) : "Công cụ chuyên dụng",
      running: running ? { videoId: running.videoId ?? null, title: running.title ?? null } : null,
      queued: queuedByRole.get(id) ?? 0,
      failed7d: outcome?.failed7d ?? 0,
      issue: outcome?.status === "returned" || outcome?.status === "failed",
      bottleneck: longestRole === id,
    }];
  }));
  const roles: OrgRole[] = ROSTER.map(({ id, title, department, responsibilities }) => ({ id, title, department, responsibilities }));
  return <OrgChart roles={roles} states={states} activity={activity} />;
}
