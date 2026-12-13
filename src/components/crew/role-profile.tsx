import Link from "next/link";
import { connection } from "next/server";
import { Loader2 } from "lucide-react";
import { Chip, type ChipTone } from "@/components/ui/chip";
import { PageHeader } from "@/components/ui/page-header";
import type { CrewJob } from "@/db/schema";
import { loadJobOverrides } from "@/lib/ai/job-routing";
import { loadCrewOverrides, roleEnabled, roleJobViews } from "@/lib/crew/overrides";
import { recentJobsForRole, roleWeekStats } from "@/lib/crew/queries";
import { DEPARTMENT_LABEL, roleById, type CrewRoleId } from "@/lib/crew/roster";
import { RoleAiEditor } from "./role-ai-editor";
import { recentSuccessRatio } from "./workforce-model";

const PERCENT = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 0 });

/** Hồ sơ vai dùng chung cho đường dẫn trực tiếp và ngăn bên trong danh sách. */
export async function RoleProfile({ roleId, compact = false }: { roleId: CrewRoleId; compact?: boolean }) {
  await connection();
  const [overrides, jobOverrides, jobs, weekStats] = await Promise.all([loadCrewOverrides(), loadJobOverrides(true), recentJobsForRole(roleId), roleWeekStats(roleId)]);
  const role = roleById(roleId);
  const jobViews = roleJobViews(role.id, jobOverrides);
  const enabled = roleEnabled(role.id, overrides);

  const success = recentSuccessRatio(jobs.map(({ status }) => status));

  return (
    <div className="page-wrap space-y-4">
      {compact ? (
        <p className="text-base text-muted">{DEPARTMENT_LABEL[role.department]} · {enabled ? "Đang bật" : "Đang tắt"}</p>
      ) : (
        <>
          <PageHeader title={role.title} backHref="/studio/crew" />
          <p className="flex flex-wrap items-center gap-2 text-base text-muted">{DEPARTMENT_LABEL[role.department]} <Chip tone={enabled ? "ok" : "idle"}>{enabled ? "Đang bật" : "Đang tắt"}</Chip></p>
        </>
      )}

      <section className="glass grid grid-cols-2 gap-4 rounded-2xl p-4 text-base sm:grid-cols-4">
        <Stat label="Việc / 7 ngày" value={String(weekStats.jobs)} />
        <Stat label="Thời gian TB" value={weekStats.avgMinutes ? `${weekStats.avgMinutes.toFixed(0)} phút` : "—"} />
        <Stat label="Tỉ lệ bị trả về" value={PERCENT.format(weekStats.returnRate)} />
        <Stat label="Điểm TB" value={weekStats.avgScore != null ? weekStats.avgScore.toFixed(0) : "—"} />
      </section>

      <section className="glass space-y-4 rounded-2xl p-4">
        <h2 className="text-xl font-bold">Chuỗi AI</h2>
        <RoleAiEditor role={role.id} jobs={jobViews} optional={Boolean(role.optional)} initialEnabled={enabled} initialClipLimit={overrides[role.id]?.limit} />
      </section>

      <section aria-label="Thông tin thực thi" className="glass space-y-3 rounded-2xl p-4 text-base">
        <StatusField label="Prompt hệ thống" value={jobViews.length ? "Được dựng ở bước thực thi. Vai chưa có prompt cấu hình riêng." : "Vai không dùng chuỗi AI văn bản."} />
        <StatusField label="Chạy đồng thời" value="Chưa có giới hạn cấu hình theo vai." />
        <StatusField label="Tỉ lệ thành công gần đây" value={success ? `${PERCENT.format(success.successful / success.attempts)} · ${success.successful}/${success.attempts} lượt có kết quả` : "Chưa có lượt có kết quả."} />
      </section>
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3">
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
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Field({ label, items }: { label: string; items: string[] }) {
  return (
    <div className="glass space-y-2 rounded-2xl p-4">
      <h3 className="text-base font-bold">{label}</h3>
      {items.length === 0 ? (
        <p className="text-base text-muted">—</p>
      ) : (
        <ul className="list-disc space-y-1 pl-5 text-base">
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
    <div className="glass space-y-2 rounded-2xl p-4">
      <h3 className="text-base font-bold">{label}</h3>
      <p className="text-base leading-relaxed">{value}</p>
    </div>
  );
}

const JOB_STATUS_LABEL: Record<CrewJob["status"], string> = { queued: "Chờ", running: "Đang làm", done: "Xong", returned: "Bị trả về", failed: "Lỗi", skipped: "Bỏ qua" };
const JOB_STATUS_TONE: Record<CrewJob["status"], ChipTone> = { queued: "idle", running: "run", done: "ok", returned: "warn", failed: "bad", skipped: "idle" };

function RecentJobs({ jobs }: { jobs: CrewJob[] }) {
  return (
    <section aria-labelledby="recent-jobs" className="glass space-y-3 rounded-2xl p-4">
      <h2 id="recent-jobs" className="text-xl font-bold">20 việc gần nhất</h2>
      {jobs.length === 0 ? (
        <p className="text-base text-muted">Chưa có lượt việc nào. Vai này sẽ hiện ở đây sau lần chạy đầu tiên.</p>
      ) : (
        <ul className="divide-y divide-white/[.06]">
          {jobs.map((job) => (
            <li key={job.id} className="space-y-1 py-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Chip tone={JOB_STATUS_TONE[job.status]}>{job.status === "running" && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}{JOB_STATUS_LABEL[job.status]}</Chip>
                {job.videoId ? <Link className="inline-flex min-h-11 items-center text-base underline underline-offset-2" href={`/videos/${job.videoId}`}>Video #{job.videoId}</Link> : <span className="text-base text-muted">Không gắn video</span>}
              </div>
              {job.summary && <p className="break-words text-base">{job.summary}</p>}
              {job.model && <p className="break-all text-sm text-muted">{job.model}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
