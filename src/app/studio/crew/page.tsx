import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { RoleProfile } from "@/components/crew/role-profile";
import { Workforce } from "@/components/crew/workforce";
import { WorkforceDrawer } from "@/components/crew/workforce-drawer";
import { observedRoleActivity } from "@/components/crew/workforce-model";
import { PageHeader } from "@/components/page-header";
import { crewRoutes, loadCrewOverrides, primaryRouteLabel } from "@/lib/crew/overrides";
import { crewRosterOverview } from "@/lib/crew/queries";
import { DEPARTMENT_LABEL, isCrewRoleId, roleById, ROSTER } from "@/lib/crew/roster";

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
      <Suspense fallback={<p className="text-sm text-muted">Đang tải danh sách…</p>}>
        <Roster />
      </Suspense>
      <Suspense fallback={null}>
        <SelectedRole searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Roster() {
  await connection();
  const [{ running, stats }, overrides] = await Promise.all([crewRosterOverview(), loadCrewOverrides()]);
  const runningByRole = new Map(running.map((job) => [job.role, job]));
  const rows = ROSTER.map(({ id, title, department }) => ({
    id,
    title,
    department,
    departmentLabel: DEPARTMENT_LABEL[department],
    primaryAi: crewRoutes(id, overrides).length ? primaryRouteLabel(id, overrides) : "Công cụ chuyên dụng",
    ...observedRoleActivity(runningByRole.get(id)),
    jobs7d: stats.byRole[id].jobs,
    bottleneck: stats.bottleneck === id,
  }));
  return <Workforce rows={rows} />;
}

async function SelectedRole({ searchParams }: { searchParams: PageProps<"/studio/crew">["searchParams"] }) {
  const { role } = await searchParams;
  if (typeof role !== "string" || !isCrewRoleId(role)) return null;
  return (
    <WorkforceDrawer key={role} title={roleById(role).title}>
      <Suspense fallback={<p className="text-sm text-muted">Đang tải hồ sơ…</p>}>
        <RoleProfile roleId={role} compact />
      </Suspense>
    </WorkforceDrawer>
  );
}
