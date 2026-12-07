import Link from "next/link";
import { Suspense } from "react";
import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { PageHeader } from "@/components/page-header";
import { StudioTelemetry } from "@/components/studio-telemetry";
import { PROVIDERS } from "@/lib/ai/routing";
import { isCrewRoleId, roleById } from "@/lib/crew/roster";
import { formatTime, STATUS_LABEL } from "@/lib/flow/model";
import { fetchKaggleGpuQuota } from "@/lib/kaggle-quota";
import { BADGE_BASE, TONE_DONE, TONE_ERROR, TONE_NEUTRAL, TONE_RUN, TONE_WAIT } from "@/lib/studio/ops-status-tone";
import { ATTEMPT_STATE_LABELS } from "@/lib/studio/task-state";
import { loadStudioMonitor, loadTaskBoard, snapshotFingerprint, type MonitorSnapshot } from "@/lib/studio/telemetry";
import { cachedLimits } from "@/lib/cached";
import { quotaBalance } from "@/lib/limits";

const pipelineStatusLabels = { ...STATUS_LABEL, uploading: ["Đang đăng"], upload_failed: ["Đăng lỗi"] };
const SECONDS_PER_HOUR = 3600;
const GPU_STAGES = { upload: "Tải dữ liệu lên", queued: "Chờ GPU", running: "Đang xử lý", download: "Tải clip về", done: "Hoàn tất" };
const STATUS_BAR: Partial<Record<string, string>> = {
  failed: "bg-red-400", upload_failed: "bg-red-400", queued: "bg-white/40", rendering: "bg-cyan-400", uploading: "bg-cyan-400",
  awaiting_approval: "bg-amber-300", held: "bg-amber-300", ready: "bg-emerald-400", published: "bg-emerald-400",
};
const ATTEMPT_TONE: Partial<Record<string, string>> = {
  failed: TONE_ERROR, returned: TONE_WAIT, running: TONE_RUN, done: TONE_DONE, skipped: TONE_NEUTRAL, queued: TONE_NEUTRAL,
};
const CARD = "rounded-xl border border-white/10 bg-black/25 p-4";
const LINK = "text-xs text-gold hover:underline";
const GITHUB_RUN_URL = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+$/;

async function KaggleQuota() {
  "use cache";
  cacheLife("minutes");
  const quota = await fetchKaggleGpuQuota();
  return (
    <section className={`${CARD} space-y-1.5`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Hạn mức GPU · Kaggle</h2>
      </div>
      {quota ? (
        <p className="text-sm">
          {(quota.usedSeconds / SECONDS_PER_HOUR).toFixed(1)} / {(quota.totalSeconds / SECONDS_PER_HOUR).toFixed(1)} giờ
          <span className="text-xs text-muted"> · kỳ mới <time dateTime={quota.refreshAt}>{formatTime(quota.refreshAt)}</time></span>
        </p>
      ) : <p className="text-sm text-muted">Chưa đọc được hạn mức từ Kaggle.</p>}
    </section>
  );
}

function ObservedRuns({ monitor }: { monitor: MonitorSnapshot }) {
  return (
    <section className={CARD}>
      <h2 className="text-sm font-semibold">Đang render và đăng</h2>
      {!monitor.active.length && <p className="mt-2 text-sm text-muted">Chưa có video đang render hoặc đăng.</p>}
      <ul className="mt-1 divide-y divide-white/10">
        {monitor.active.map((worker) => (
          <li key={worker.id} className="py-2.5 text-sm">
            <div className="flex min-w-0 items-center gap-3">
              <Link href={`/studio/tasks?task=${worker.id}#task-detail`} title={worker.title} className="min-w-0 flex-1 truncate font-medium hover:underline">{worker.title}</Link>
              {worker.runUrl && GITHUB_RUN_URL.test(worker.runUrl) && <a href={worker.runUrl} className={`${LINK} shrink-0`}>GitHub</a>}
              <span className={`${BADGE_BASE} shrink-0 ${worker.uploadStatus === "uploading" ? TONE_WAIT : TONE_RUN}`}>{worker.uploadStatus === "uploading" ? "Đang đăng" : "Đang dựng"}</span>
              <time className="hidden w-24 shrink-0 text-right text-xs tabular-nums text-muted sm:block" title="Lần ghi DB gần nhất" dateTime={worker.updatedAt.toISOString()}>{formatTime(worker.updatedAt.toISOString())}</time>
            </div>
            {worker.kaggle && <p className="mt-0.5 truncate text-xs text-muted">Kaggle · {GPU_STAGES[worker.kaggle.stage]} · {worker.kaggle.done}/{worker.kaggle.total} clip</p>}
            {worker.errors.map(({ step, error }) => <p key={step} className="mt-0.5 line-clamp-1 text-xs text-red-300/90" title={`${step} · ${error}`}>{step} · {error}</p>)}
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProviderStatus({ monitor }: { monitor: MonitorSnapshot }) {
  const measured = PROVIDERS.filter((provider) => provider.cli && monitor.cli[provider.id]);
  return (
    <section className={`${CARD} space-y-3`}>
      <h2 className="text-sm font-semibold">Nhà cung cấp AI</h2>
      {measured.length > 0 && (
        <ul className="divide-y divide-white/10 text-sm">
          {measured.map(({ id, label }) => {
            const cliResult = monitor.cli[id]!;
            return (
              <li key={id} className="flex min-w-0 items-center gap-2 py-1.5">
                <span className="flex-1">{label}</span>
                {cliResult.error && <span className="min-w-0 max-w-[50%] truncate text-xs text-red-300/90" title={cliResult.error}>{cliResult.error}</span>}
                <span className={`${BADGE_BASE} shrink-0 ${cliResult.ok ? TONE_DONE : TONE_ERROR}`}>{cliResult.ok ? "OK" : "Lỗi"}</span>
                <time className="shrink-0 text-xs tabular-nums text-muted" dateTime={cliResult.at}>{formatTime(cliResult.at)}</time>
              </li>
            );
          })}
        </ul>
      )}
      <div className={measured.length ? "border-t border-white/10 pt-3" : ""}>
        <h3 className="text-xs font-medium text-muted">Lượt gọi trong kỳ hiện tại</h3>
        {!monitor.usage.length && <p className="mt-1 text-xs text-muted">Chưa có lượt gọi được ghi nhận.</p>}
        <ul className="mt-1 max-h-44 divide-y divide-white/10 overflow-y-auto">
          {monitor.usage.map((usage) => (
            <li key={usage.model} className="flex min-w-0 items-center justify-between gap-2 py-1 text-xs">
              <span className="min-w-0 truncate" title={usage.model}>{usage.model}</span>
              <span className={`shrink-0 ${usage.limited ? "text-red-300" : "text-muted"}`} title={usage.limited ? "Hệ thống đã gặp giới hạn" : undefined}>{usage.calls} lượt{usage.limited && " · chạm giới hạn"}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function failureReason({ error, uploadError }: { error: string | null; uploadError: string | null }) {
  if (error) return `Pipeline · ${error}`;
  if (uploadError) return `Đăng YouTube · ${uploadError}`;
  return null;
}

function PipelineEvents({ monitor }: { monitor: MonitorSnapshot }) {
  const hasFailures = monitor.failures.length > 0;
  const hasAttempts = monitor.attempts.length > 0;
  return (
    <section className={`${CARD} space-y-3`}>
      <h2 className="text-sm font-semibold">Lỗi và sự cố</h2>
      {!hasFailures && !hasAttempts && <p className="text-sm text-muted">Không có lỗi hay lượt gặp sự cố.</p>}
      {hasFailures && (
        <div>
          <h3 className="text-xs font-medium text-muted">Video lỗi gần đây</h3>
          <ul className="max-h-56 divide-y divide-white/10 overflow-y-auto">
            {monitor.failures.map((failure) => {
              const reason = failureReason(failure);
              return (
                <li key={failure.id} className="py-2 text-sm">
                  <Link href={`/studio/tasks?task=${failure.id}#task-detail`} title={failure.title} className="block truncate font-medium hover:underline">{failure.title}</Link>
                  {reason && <p className="line-clamp-1 text-xs text-red-300/90" title={reason}>{reason}</p>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {hasAttempts && (
        <div>
          <h3 className="text-xs font-medium text-muted">Lượt của đoàn phim đang chạy hoặc gặp sự cố</h3>
          <ul className="max-h-64 divide-y divide-white/10 overflow-y-auto">
            {monitor.attempts.map((attempt) => (
              <li key={attempt.id} className="py-2 text-sm">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="min-w-0 flex-1 truncate font-medium">{isCrewRoleId(attempt.role) ? roleById(attempt.role).title : attempt.role} · Lượt {attempt.attempt}</span>
                  {attempt.videoId !== null && <Link href={`/studio/tasks?task=${attempt.videoId}#task-detail`} className={`${LINK} shrink-0`}>#{attempt.videoId}</Link>}
                  {isCrewRoleId(attempt.role) && <Link href={`/studio/crew?role=${attempt.role}&tab=execution&run=${attempt.id}`} className={`${LINK} shrink-0`}>Kiểm tra</Link>}
                  <span className={`${BADGE_BASE} shrink-0 ${ATTEMPT_TONE[attempt.status] ?? TONE_NEUTRAL}`}>{ATTEMPT_STATE_LABELS[attempt.status] ?? attempt.status}</span>
                </div>
                {(attempt.summary || attempt.model) && <p className="line-clamp-1 text-xs text-muted" title={attempt.summary ?? undefined}>{[attempt.model, attempt.summary].filter(Boolean).join(" · ")}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}


async function MonitorContent() {
  await connection();
  const monitor = await loadStudioMonitor();
  return (
    <div className="space-y-4">
      <PageHeader title="Tình trạng" description="Đang chạy gì, hỏng gì, còn bao nhiêu lượt AI và GPU." actions={<StudioTelemetry view="monitor" fingerprint={snapshotFingerprint(monitor)} />} />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <ObservedRuns monitor={monitor} />
          <PipelineEvents monitor={monitor} />
          <Suspense fallback={<p className="text-sm text-muted">Đang tải việc gần đây…</p>}><RecentJobs /></Suspense>
        </div>
        <div className="min-w-0 space-y-4">
          <PipelineCounts monitor={monitor} />
          <Suspense fallback={<p className="text-sm text-muted">Đang đọc hạn mức Kaggle…</p>}><KaggleQuota /></Suspense>
          <Suspense fallback={<p className="text-sm text-muted">Đang đọc hạn mức AI…</p>}><AiQuota /></Suspense>
          <ProviderStatus monitor={monitor} />
        </div>
      </div>
    </div>
  );
}

/** Hàng đợi theo trạng thái — bấm sang đúng tab trang Video. */
function PipelineCounts({ monitor }: { monitor: MonitorSnapshot }) {
  const peak = Math.max(1, ...monitor.renderCounts.map(row => row.total));
  return (
    <section className={`${CARD} space-y-2`}>
      <header className="flex items-baseline justify-between"><h2 className="text-sm font-semibold">Hàng đợi video</h2><Link href="/videos" className={LINK}>Mở Video</Link></header>
      {monitor.renderCounts.length === 0 && <p className="text-sm text-muted">Không có video đang chờ, đang chạy hay lỗi.</p>}
      {monitor.renderCounts.map(({ status, total }) => (
        <div key={status} className="grid grid-cols-[6.5rem_1fr_2rem] items-center gap-2 text-xs">
          <span className="truncate">{pipelineStatusLabels[status][0]}</span>
          <div className="h-1.5 overflow-hidden rounded bg-white/5" role="img" aria-label={`${pipelineStatusLabels[status][0]}: ${total}`}>
            <div className={`h-full ${STATUS_BAR[status] ?? "bg-white/30"}`} style={{ width: `${total / peak * 100}%` }} />
          </div>
          <span className="text-right tabular-nums">{total}</span>
        </div>
      ))}
    </section>
  );
}

/** Hạn mức AI gói: một dòng mỗi nhà cung cấp, chỉ số đã đo/xác minh; phần chưa đo gom một dòng. */
async function AiQuota() {
  const providers = await cachedLimits();
  const known = providers.filter((p) => p.source === "api" || p.source === "measured");
  const unknown = providers.filter((p) => !known.includes(p));
  return (
    <section className={CARD}>
      <h2 className="text-sm font-semibold">Hạn mức AI</h2>
      <ul className="mt-1 divide-y divide-white/10 text-xs">
        {known.map((p) => (
          <li key={p.id} className="flex items-baseline justify-between gap-3 py-1.5" title={p.note ?? undefined}>
            <span className="min-w-0 truncate text-zinc-200">{p.name}</span>
            <span className="shrink-0 text-right text-muted">{p.windows.map((w) => `${w.label} · ${quotaBalance(p.source, w) ?? "chưa đo"}`).join(" · ")}</span>
          </li>
        ))}
      </ul>
      {unknown.length > 0 && <p className="mt-1 text-xs text-muted">Chưa đo được: {unknown.map((p) => p.name).join(", ")}</p>}
    </section>
  );
}

/** 12 lượt việc gần nhất của đoàn phim; bấm sang lịch sử đầy đủ. */
async function RecentJobs() {
  const board = await loadTaskBoard({});
  return (
    <section className={CARD}>
      <header className="flex items-baseline justify-between"><h2 className="text-sm font-semibold">Việc gần đây</h2><Link href="/studio/tasks" className={LINK}>Xem tất cả</Link></header>
      <ul className="mt-1 divide-y divide-white/10">
        {board.jobs.slice(0, 12).map((job) => {
          const bad = job.status === "failed" || job.status === "returned";
          return (
            <li key={job.id} className="py-2 text-sm">
              <div className="flex min-w-0 items-center gap-3">
                <span className={`${BADGE_BASE} w-20 shrink-0 text-center ${JOB_TONE[job.status] ?? TONE_NEUTRAL}`}>{ATTEMPT_STATE_LABELS[job.status] ?? job.status}</span>
                <span className="w-28 shrink-0 truncate font-medium">{isCrewRoleId(job.role) ? roleById(job.role).title : job.role}</span>
                <span className="min-w-0 flex-1 truncate text-zinc-300">{job.episode ?? job.project ?? ""}</span>
                {job.startedAt && <time className="w-24 shrink-0 text-right text-xs tabular-nums text-muted" dateTime={job.startedAt.toISOString()}>{formatTime(job.startedAt.toISOString())}</time>}
              </div>
              {job.summary && <p title={job.summary} className={`mt-0.5 line-clamp-1 pl-[calc(5rem+0.75rem)] text-xs ${bad ? "text-red-300/90" : "text-muted"}`}>{job.summary}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const JOB_TONE: Partial<Record<string, string>> = { failed: TONE_ERROR, returned: TONE_WAIT, running: TONE_RUN, done: TONE_DONE };

/** Persisted runner and provider health, recent failures, and measured Kaggle capacity. */
export default function MonitorPage() {
  return (
    <Suspense fallback={<PageHeader title="Tình trạng" description="Đang đọc dữ liệu vận hành…" />}>
      <MonitorContent />
    </Suspense>
  );
}
