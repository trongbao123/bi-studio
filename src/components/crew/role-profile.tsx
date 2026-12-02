import Link from "next/link";
import { connection } from "next/server";
import { Loader2 } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import type { CrewJob } from "@/db/schema";
import { crewRoutes, loadCrewOverrides, roleEnabled } from "@/lib/crew/overrides";
import { recentJobsForRole, roleWeekStats } from "@/lib/crew/queries";
import { DEPARTMENT_LABEL, roleById, type CrewRoleId } from "@/lib/crew/roster";
import { RoleAiEditor } from "./role-ai-editor";
import { recentSuccessRatio } from "./workforce-model";

const PERCENT = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 0 });

/** Hồ sơ vai dùng chung cho đường dẫn trực tiếp và ngăn bên trong danh sách. */
export async function RoleProfile({ roleId, compact = false }: { roleId: CrewRoleId; compact?: boolean }) {
  await connection();
  const [overrides, jobs, weekStats] = await Promise.all([loadCrewOverrides(), recentJobsForRole(roleId), roleWeekStats(roleId)]);
  const role = roleById(roleId);
  const routes = crewRoutes(role.id, overrides);
  const enabled = roleEnabled(role.id, overrides);

  const success = recentSuccessRatio(jobs.map(({ status }) => status));

  return (
    <div className="space-y-5">
      {compact ? (
        <p className="text-sm text-muted">{DEPARTMENT_LABEL[role.department]} · {enabled ? "Đang bật" : "Đang tắt"}</p>
      ) : (
        <PageHeader eyebrow={DEPARTMENT_LABEL[role.department]} title={role.title} description={enabled ? "Đang bật" : "Đang tắt"} />
      )}

      <section className="glass grid grid-cols-2 gap-4 rounded-2xl p-5 text-sm sm:grid-cols-4">
        <Stat label="Việc / 7 ngày" value={String(weekStats.jobs)} />
        <Stat label="Thời gian TB" value={weekStats.avgMinutes ? `${weekStats.avgMinutes.toFixed(0)} phút` : "—"} />
        <Stat label="Tỉ lệ bị trả về" value={PERCENT.format(weekStats.returnRate)} />
        <Stat label="Điểm TB" value={weekStats.avgScore != null ? weekStats.avgScore.toFixed(0) : "—"} />
      </section>

      <section className="glass space-y-4 rounded-2xl p-5">
        <h2 className="text-lg font-semibold">Chuỗi AI</h2>
        <RoleAiEditor role={role.id} initialRoutes={routes} hasTextChain={role.models.length > 0} optional={Boolean(role.optional)} initialEnabled={enabled} initialClipLimit={overrides[role.id]?.limit} inDrawer={compact} />
      </section>

      <section aria-label="Thông tin thực thi" className="space-y-3 rounded-xl border border-border bg-surface-1 p-4 text-sm">
        <StatusField label="Prompt hệ thống" value={role.models.length ? "Được dựng ở bước thực thi. Vai chưa có prompt cấu hình riêng." : "Vai không dùng chuỗi AI văn bản."} />
        <StatusField label="Chạy đồng thời" value="Chưa có giới hạn cấu hình theo vai." />
        <StatusField label="Tỉ lệ thành công gần đây" value={success ? `${PERCENT.format(success.successful / success.attempts)} · ${success.successful}/${success.attempts} lượt có kết quả` : "Chưa có lượt có kết quả."} />
      </section>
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
    </div>
  );
}

function StatusField({ label, value }: { label: string; value: string }) {
  return <p><span className="font-medium">{label}</span><span className="ml-2 text-muted">{value}</span></p>;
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
    <div className="glass space-y-2 rounded-2xl p-5">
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
    <div className="glass space-y-2 rounded-2xl p-5">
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
        <div className="glass overflow-x-auto rounded-2xl">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted">
                <th className="px-4 py-3 font-medium">Video</th>
                <th className="px-4 py-3 font-medium">Tóm tắt</th>
                <th className="px-4 py-3 font-medium">Worker ghi nhận</th>
                <th className="px-4 py-3 text-right font-medium">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {jobs.map((job) => (
                <tr key={job.id}>
                  <td className="px-4 py-2.5 text-xs text-muted">{job.videoId ? <Link className="underline underline-offset-2" href={`/videos/${job.videoId}`}>#{job.videoId}</Link> : "—"}</td>
                  <td className="px-4 py-2.5">{job.summary ?? "—"}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-foreground/80">{job.model ?? "—"}</td>
                  <td className="px-4 py-2.5 text-right text-xs">
                    {job.status === "running" ? (
                      <span className="inline-flex items-center gap-1.5 text-accent-2">
                        <Loader2 className="size-3 animate-spin" aria-hidden="true" /> {JOB_STATUS_LABEL[job.status]}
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
