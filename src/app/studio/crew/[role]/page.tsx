import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { RoleAiEditor } from "@/components/crew/role-ai-editor";
import type { CrewJob } from "@/db/schema";
import { crewRoutes, loadCrewOverrides, roleEnabled } from "@/lib/crew/overrides";
import { recentJobsForRole, roleWeekStats } from "@/lib/crew/queries";
import { DEPARTMENT_LABEL, isCrewRoleId, roleById } from "@/lib/crew/roster";

export default function CrewRolePage({ params }: PageProps<"/studio/crew/[role]">) {
  return (
    <div className="space-y-8">
      <Suspense fallback={<p className="text-sm text-muted">Đang tải hồ sơ…</p>}>
        <RoleProfile params={params} />
      </Suspense>
    </div>
  );
}

async function RoleProfile({ params }: { params: Promise<{ role: string }> }) {
  await connection();
  const { role: raw } = await params;
  if (!isCrewRoleId(raw)) notFound();
  const role = roleById(raw);

  const [overrides, jobs, weekStats] = await Promise.all([loadCrewOverrides(), recentJobsForRole(role.id), roleWeekStats(role.id)]);
  const routes = crewRoutes(role.id, overrides);
  const enabled = roleEnabled(role.id, overrides);

  return (
    <>
      <PageHeader
        eyebrow={DEPARTMENT_LABEL[role.department]}
        title={role.title}
        description={`${role.channels.join(", ")} — ${enabled ? "đang bật" : "đang tắt"}${role.optional ? " (vai tuỳ chọn)" : ""}`}
      />

      <section className="glass reveal grid grid-cols-2 gap-4 rounded-2xl p-5 text-sm sm:grid-cols-4">
        <Stat label="Việc / 7 ngày" value={String(weekStats.jobs)} />
        <Stat label="Thời gian TB" value={weekStats.avgMinutes ? `${weekStats.avgMinutes.toFixed(0)} phút` : "—"} />
        <Stat label="Tỉ lệ bị trả về" value={`${(weekStats.returnRate * 100).toFixed(0)}%`} />
        <Stat label="Điểm TB" value={weekStats.avgScore != null ? weekStats.avgScore.toFixed(0) : "—"} />
      </section>

      <section className="glass reveal space-y-4 rounded-2xl p-5">
        <h2 className="text-lg font-semibold">Chuỗi AI</h2>
        <RoleAiEditor role={role.id} initialRoutes={routes} hasTextChain={role.models.length > 0} optional={Boolean(role.optional)} initialEnabled={enabled} initialClipLimit={overrides[role.id]?.limit} />
      </section>

      {/* 10 trường hồ sơ (spec §10): trách nhiệm, kỹ năng, công cụ, trí nhớ, quyền, đầu vào, đầu ra, chuẩn nghiệm thu, dự phòng, kênh. */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Trách nhiệm" items={role.responsibilities} />
        <Field label="Kỹ năng" items={role.skills} />
        <Field label="Công cụ" items={role.tools} />
        <Field label="Trí nhớ (Sổ kinh nghiệm)" items={role.memory.map((scope) => roleById(scope).title)} />
        <Field label="Quyền" items={role.permissions} />
        <Field label="Kênh" items={role.channels} />
        <TextField label="Đầu vào" value={role.input} />
        <TextField label="Đầu ra" value={role.output} />
        <TextField label="Chuẩn nghiệm thu" value={role.qualityGate} />
        <TextField label="Dự phòng khi lỗi" value={role.fallback} />
      </section>

      <RecentJobs jobs={jobs} />
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Field({ label, items }: { label: string; items: string[] }) {
  return (
    <div className="glass reveal space-y-2 rounded-2xl p-5">
      <h3 className="text-sm font-semibold text-muted">{label}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted">—</p>
      ) : (
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TextField({ label, value }: { label: string; value: string }) {
  return (
    <div className="glass reveal space-y-2 rounded-2xl p-5">
      <h3 className="text-sm font-semibold text-muted">{label}</h3>
      <p className="text-sm leading-relaxed">{value}</p>
    </div>
  );
}

const JOB_STATUS_LABEL: Record<CrewJob["status"], string> = { queued: "Chờ", running: "Đang làm", done: "Xong", returned: "Bị trả về", failed: "Lỗi", skipped: "Bỏ qua" };

function RecentJobs({ jobs }: { jobs: CrewJob[] }) {
  return (
    <section aria-labelledby="recent-jobs" className="space-y-4">
      <h2 id="recent-jobs" className="text-lg font-semibold">
        20 việc gần nhất
      </h2>
      {jobs.length === 0 ? (
        <p className="text-sm text-muted">Chưa có lượt việc nào.</p>
      ) : (
        <div className="glass reveal overflow-x-auto rounded-2xl">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted">
                <th className="px-4 py-3 font-medium">Video</th>
                <th className="px-4 py-3 font-medium">Tóm tắt</th>
                <th className="px-4 py-3 font-medium">AI</th>
                <th className="px-4 py-3 text-right font-medium">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {jobs.map((job) => (
                <tr key={job.id}>
                  <td className="px-4 py-2.5 text-xs text-muted">{job.videoId ? `#${job.videoId}` : "—"}</td>
                  <td className="px-4 py-2.5">{job.summary ?? "—"}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-foreground/80">{job.model ?? "—"}</td>
                  <td className="px-4 py-2.5 text-right text-xs">
                    {job.status === "running" ? (
                      <span className="inline-flex items-center gap-1.5 text-accent-2">
                        <Loader2 size={12} className="animate-spin" /> {JOB_STATUS_LABEL[job.status]}
                      </span>
                    ) : (
                      <span className="text-muted">{JOB_STATUS_LABEL[job.status]}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
