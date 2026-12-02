import Link from "next/link";
import { Suspense } from "react";
import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { PageHeader } from "@/components/page-header";
import { MetricChart } from "@/components/crew/metric-chart";
import { StudioTelemetry } from "@/components/studio-telemetry";
import { PROVIDERS } from "@/lib/ai/routing";
import { isCrewRoleId, roleById } from "@/lib/crew/roster";
import { formatTime, STATUS_LABEL } from "@/lib/flow/model";
import { fetchKaggleGpuQuota } from "@/lib/kaggle-quota";
import { pressureAttemptHref } from "@/lib/studio/metric-series";
import { ATTEMPT_STATE_LABELS } from "@/lib/studio/task-state";
import { loadStudioMonitor, snapshotFingerprint, type MonitorSnapshot } from "@/lib/studio/telemetry";

const pipelineStatusLabels = { ...STATUS_LABEL, uploading: ["Đang đăng"], upload_failed: ["Đăng lỗi"] };
const SECONDS_PER_HOUR = 3600;
const GPU_STAGES = { upload: "Tải dữ liệu lên", queued: "Chờ GPU", running: "Đang xử lý", download: "Tải clip về", done: "Hoàn tất" };

async function KaggleQuota() {
  "use cache";
  cacheLife("minutes");
  const quota = await fetchKaggleGpuQuota();
  return (
    <section className="glass space-y-2 rounded-xl p-4">
      <h2 className="font-semibold">Hạn mức GPU · Kaggle</h2>
      {quota ? (
        <>
          <p className="text-sm">{(quota.usedSeconds / SECONDS_PER_HOUR).toFixed(1)} / {(quota.totalSeconds / SECONDS_PER_HOUR).toFixed(1)} giờ đã dùng</p>
          <p className="text-xs text-muted">Kỳ mới <time dateTime={quota.refreshAt}>{formatTime(quota.refreshAt)}</time></p>
        </>
      ) : <p className="text-sm text-muted">Chưa đọc được hạn mức từ Kaggle.</p>}
      <Link href="/studio/gpu" className="text-xs text-gold underline">Mở GPU Center</Link>
    </section>
  );
}

function ObservedRuns({ monitor }: { monitor: MonitorSnapshot }) {
  return (
    <section className="glass rounded-xl p-4">
      <h2 className="font-semibold">Lượt render và đăng đang được ghi nhận</h2>
      <p className="mt-1 text-xs text-muted">Tối đa {monitor.limit} video có trạng thái hoạt động. Thời điểm ghi DB không xác nhận worker còn kết nối.</p>
      {!monitor.active.length && <p className="mt-3 text-sm text-muted">Chưa có video đang render hoặc đăng.</p>}
      <ul className="mt-2 divide-y divide-border">
        {monitor.active.map((worker) => (
          <li key={worker.id} className="space-y-1 py-3 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-1">
              <Link href={`/studio/tasks?task=${worker.id}#task-detail`} className="break-words text-gold underline">{worker.title}</Link>
              <span className="text-xs text-muted">{worker.uploadStatus === "uploading" ? "Đang đăng" : "Đang dựng"} · DB <time dateTime={worker.updatedAt.toISOString()}>{formatTime(worker.updatedAt.toISOString())}</time></span>
            </div>
            {worker.runUrl && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+$/.test(worker.runUrl) && (
              <a href={worker.runUrl} className="text-xs text-muted underline">Lượt chạy GitHub Actions</a>
            )}
            {worker.kaggle && <p className="text-xs text-muted">Kaggle · {GPU_STAGES[worker.kaggle.stage]} · {worker.kaggle.done}/{worker.kaggle.total} clip</p>}
            {worker.errors.map(({ step, error }) => <p key={step} className="break-words text-xs text-danger">{step} · {error}</p>)}
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProviderStatus({ monitor }: { monitor: MonitorSnapshot }) {
  return (
    <section className="glass space-y-3 rounded-xl p-4">
      <h2 className="font-semibold">Nhà cung cấp AI</h2>
      <dl className="space-y-2 text-sm">
        {PROVIDERS.filter((provider) => provider.cli).map(({ id, label }) => {
          const cliResult = monitor.cli[id];
          return (
            <div key={id}>
              <dt>{label}</dt>
              {!cliResult && <dd className="text-xs text-muted">Chưa có lần đo CLI.</dd>}
              {cliResult && <dd className="break-words text-xs text-muted">{cliResult.ok ? "Lần thử thành công" : "Lần thử lỗi"} · <time dateTime={cliResult.at}>{formatTime(cliResult.at)}</time>{cliResult.error && ` · ${cliResult.error}`}</dd>}
            </div>
          );
        })}
      </dl>
      <div className="border-t border-border pt-3">
        <h3 className="text-sm font-semibold">Lượt gọi được ghi trong kỳ hiện tại</h3>
        {!monitor.usage.length && <p className="mt-2 text-xs text-muted">Chưa có lượt gọi được ghi nhận.</p>}
        <ul className="mt-1 max-h-44 divide-y divide-border overflow-y-auto">
          {monitor.usage.map((usage) => (
            <li key={usage.model} className="flex flex-wrap justify-between gap-2 py-1 text-xs">
              <span className="break-all">{usage.model}</span>
              <span className={usage.limited ? "text-danger" : "text-muted"}>{usage.calls} lượt{usage.limited && " · Hệ thống đã gặp giới hạn"}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function PipelineEvents({ monitor }: { monitor: MonitorSnapshot }) {
  return (
    <section className="glass space-y-3 rounded-xl p-4">
      <h2 className="font-semibold">Sự kiện và lỗi pipeline</h2>
      <h3 className="mt-2 text-sm font-semibold">Video lỗi gần đây</h3>
      {!monitor.failures.length && <p className="text-xs text-muted">Chưa có video lỗi kèm thông báo.</p>}
      <ul className="max-h-56 divide-y divide-border overflow-y-auto">
        {monitor.failures.map((failure) => (
          <li key={failure.id} className="space-y-1 py-2 text-sm">
            <Link href={`/studio/tasks?task=${failure.id}#task-detail`} className="text-gold underline">{failure.title}</Link>
            {failure.error && <p className="break-words text-xs text-danger">Pipeline · {failure.error}</p>}
            {failure.uploadError && <p className="break-words text-xs text-danger">Đăng YouTube · {failure.uploadError}</p>}
          </li>
        ))}
      </ul>
      <h3 className="text-sm font-semibold">Lượt của đoàn phim đang chạy hoặc gặp sự cố</h3>
      {!monitor.attempts.length && <p className="text-xs text-muted">Không có lượt phù hợp trong nhật ký.</p>}
      <ul className="max-h-64 divide-y divide-border overflow-y-auto">
        {monitor.attempts.map((attempt) => (
          <li key={attempt.id} className="space-y-1 py-2 text-sm">
            <span>{isCrewRoleId(attempt.role) ? roleById(attempt.role).title : attempt.role} · Lượt {attempt.attempt}</span>
            {isCrewRoleId(attempt.role) && <Link href={`/studio/crew?role=${attempt.role}&tab=execution&run=${attempt.id}`} className="ml-2 text-xs text-accent-2 underline">Kiểm tra lượt</Link>}
            {attempt.videoId !== null && <Link href={`/studio/tasks?task=${attempt.videoId}#task-detail`} className="ml-2 text-xs text-gold underline">#{attempt.videoId}</Link>}
            <p className="text-xs text-muted">{ATTEMPT_STATE_LABELS[attempt.status] ?? attempt.status}{attempt.model && ` · ${attempt.model}`}</p>
            {attempt.summary && <p className="break-words text-xs text-muted">{attempt.summary}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RolePressure({ monitor }: { monitor: MonitorSnapshot }) {
  const peak = Math.max(1, ...monitor.pressure.map(row => row.issues + row.queued + row.running));
  return <section className="space-y-3 rounded-lg border border-border bg-surface-2 p-4">
    <header className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Tải công việc theo vai trò</h2>
      <span className="text-xs text-muted">Sự cố trong 24 giờ · tối đa 6 vai</span></header>
    <ul className="space-y-3">
      {monitor.pressure.map(row => {
        const href = pressureAttemptHref(row);
        const title = isCrewRoleId(row.role) ? roleById(row.role).title : row.role;
        return <li key={row.role} className="grid items-center gap-x-3 gap-y-1 text-xs sm:grid-cols-[9rem_1fr_13rem]">
          {href ? <Link href={href} className="font-medium text-accent-2 hover:underline">{title} ↗</Link> : <span>{title}</span>}
          <div className="flex h-2 overflow-hidden rounded bg-white/5" aria-hidden="true">
            <span className="bg-red-400" style={{width: `${row.issues / peak * 100}%`}} />
            <span className="bg-amber-300" style={{width: `${row.queued / peak * 100}%`}} />
            <span className="bg-cyan-400" style={{width: `${row.running / peak * 100}%`}} />
          </div>
          <span className="tabular-nums text-muted">{row.issues} sự cố · {row.queued} chờ · {row.running} đang chạy</span>
        </li>;
      })}
    </ul>
    {!monitor.pressure.length && <p className="text-sm text-muted">Chưa có lượt đang chạy, chờ hoặc gặp sự cố trong phạm vi trên.</p>}
  </section>;
}

async function MonitorContent() {
  await connection();
  const monitor = await loadStudioMonitor();
  return (
    <div className="operations-metrics">
      <PageHeader title="Live Monitor" description="Tất cả kênh" actions={<StudioTelemetry view="monitor" fingerprint={snapshotFingerprint(monitor)} />} />
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <section className="space-y-3 rounded-lg border border-border bg-surface-2 p-4">
          <header><h2 className="font-semibold">Lượt gọi AI</h2><p className="text-xs text-muted">7 ngày theo kỳ Pacific · — chưa ghi nhận</p></header>
          <MetricChart series={monitor.dailyCalls} unit="lượt" />
        </section>
        <section className="space-y-3 rounded-lg border border-border bg-surface-2 p-4">
          <h2 className="font-semibold">Trạng thái dây chuyền</h2>
          {monitor.renderCounts.length === 0 && <p className="text-sm text-muted">Không có video trong hàng đợi, đang chạy hoặc cần xử lý.</p>}
          {monitor.renderCounts.map(({ status, total }) => (
            <div key={status} className="grid grid-cols-[6.5rem_1fr_2rem] items-center gap-2 text-xs">
              <span>{pipelineStatusLabels[status][0]}</span>
              <meter aria-label={pipelineStatusLabels[status][0]} min={0} max={Math.max(1, ...monitor.renderCounts.map(row => row.total))} value={total} className="w-full" />
              <span className="text-right tabular-nums">{total}</span>
            </div>
          ))}
        </section>
      </div>
      <RolePressure monitor={monitor} />
      <div className="grid items-start gap-4 xl:grid-cols-[3fr_2fr]">
        <div className="space-y-4">
          <ObservedRuns monitor={monitor} />
          <PipelineEvents monitor={monitor} />
        </div>
        <div className="space-y-4">
          <ProviderStatus monitor={monitor} />
          <Suspense fallback={<p className="text-sm text-muted">Đang đọc hạn mức Kaggle…</p>}><KaggleQuota /></Suspense>
        </div>
      </div>
    </div>
  );
}

/** Persisted runner and provider health, recent failures, and measured Kaggle capacity. */
export default function MonitorPage() {
  return (
    <Suspense fallback={<PageHeader title="Live Monitor" description="Đang đọc dữ liệu vận hành…" />}>
      <MonitorContent />
    </Suspense>
  );
}
