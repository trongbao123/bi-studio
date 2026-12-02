import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ArrowLeft, Loader2 } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { loadCrewOverrides, primaryRouteLabel } from "@/lib/crew/overrides";
import { crewRosterOverview } from "@/lib/crew/queries";
import { DEPARTMENT_LABEL, ROSTER, type CrewRoleId } from "@/lib/crew/roster";

export const metadata: Metadata = { title: "Nhân sự AI" };

export default function CrewRosterPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Đoàn phim"
        title="Nhân sự AI"
        actions={
          <>
            <Link href="/studio" className="btn-secondary"><ArrowLeft size={16} aria-hidden="true" /> Về Đoàn phim</Link>
            <Link href="/videos?loc=running" className="btn-secondary">Xem tiến trình video</Link>
          </>
        }
        description="Chọn một vai để xem việc đã làm hoặc đổi AI phụ trách. Để theo dõi từng bước dựng, mở tiến trình của video."
      />
      <Suspense fallback={<p className="text-sm text-muted">Đang tải danh sách…</p>}>
        <Roster />
      </Suspense>
    </div>
  );
}

async function Roster() {
  await connection();
  const [{ running, stats }, overrides] = await Promise.all([crewRosterOverview(), loadCrewOverrides()]);
  const runningRoles = new Set(running.map((job) => job.role));
  const departments = [...new Set(ROSTER.map((role) => role.department))];

  return (
    <div className="space-y-10">
      {departments.map((dept) => (
        <section key={dept} aria-labelledby={`dept-${dept}`} className="space-y-4">
          <h2 id={`dept-${dept}`} className="text-lg font-semibold">
            {DEPARTMENT_LABEL[dept]}
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ROSTER.filter((role) => role.department === dept).map((role) => (
              <RoleCard
                key={role.id}
                roleId={role.id}
                title={role.title}
                aiLabel={primaryRouteLabel(role.id, overrides)}
                working={runningRoles.has(role.id)}
                jobs7d={stats.byRole[role.id].jobs}
                bottleneck={stats.bottleneck === role.id}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

type RoleCardProps = { roleId: CrewRoleId; title: string; aiLabel: string; working: boolean; jobs7d: number; bottleneck: boolean };

function RoleCard({ roleId, title, aiLabel, working, jobs7d, bottleneck }: RoleCardProps) {
  return (
    <Link href={`/studio/crew/${roleId}`} className="glass reveal lift block rounded-2xl p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold">{title}</p>
          <p className="truncate text-xs text-muted">{aiLabel}</p>
        </div>
        {bottleneck && <span className="chip chip-warn shrink-0">Nút thắt</span>}
      </div>
      <div className="mt-3 flex items-center justify-between text-xs">
        {working ? (
          <span className="flex items-center gap-1.5 text-accent-2">
            <Loader2 size={13} className="animate-spin" /> Đang làm
          </span>
        ) : (
          <span className="text-muted">Rảnh</span>
        )}
        <span className="text-muted">{jobs7d} việc / 7 ngày</span>
      </div>
    </Link>
  );
}
