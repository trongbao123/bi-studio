import Link from "next/link";
import { Suspense } from "react";
import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { PageHeader } from "@/components/ui/page-header";
import { StudioTelemetry } from "@/components/studio-telemetry";
import { PROVIDERS } from "@/lib/ai/routing";
import { isCrewRoleId, roleById } from "@/lib/crew/roster";
import { formatTime, STATUS_LABEL, TITLES, type NodeId } from "@/lib/flow/model";
import { fetchKaggleGpuQuota } from "@/lib/kaggle-quota";
import { BADGE_BASE, TONE_ERROR, TONE_RUN, TONE_WAIT } from "@/lib/studio/ops-status-tone";
import { RENDER_IDLE_WARN_MINUTES } from "@/lib/studio/render-progress";
import { ATTEMPT_STATE_LABELS } from "@/lib/studio/task-state";
import { loadStudioMonitor, snapshotFingerprint, type MonitorSnapshot } from "@/lib/studio/telemetry";
import { cachedLimits } from "@/lib/cached";
import { quotaBalance } from "@/lib/limits";
import { SURFACE_CARD_CLASS } from "@/lib/studio/constants/surface.constant";
import { isQuotaAlarm } from "@/lib/studio/quota-tone";

const pipelineStatusLabels = { ...STATUS_LABEL, uploading: ["Đang đăng"], upload_failed: ["Đăng lỗi"] };
const SECONDS_PER_HOUR = 3600;
/** Thang phần trăm của tỉ lệ GPU đã dùng. */
const PERCENT_SCALE = 100;
const GPU_STAGES = { upload: "Tải dữ liệu lên", queued: "Chờ GPU", running: "Đang xử lý", download: "Tải clip về", done: "Hoàn tất" };
const STATUS_BAR: Partial<Record<string, string>> = {
  failed: "bg-red-400", upload_failed: "bg-red-400", queued: "bg-white/40", rendering: "bg-cyan-400", uploading: "bg-cyan-400",
  awaiting_approval: "bg-amber-300", held: "bg-amber-300", ready: "bg-emerald-400", published: "bg-emerald-400",
};
/** Nền thẻ của các khối trang Tình trạng. */
const PANEL = SURFACE_CARD_CLASS;
const LINK = "inline-flex min-h-11 items-center text-sm text-gold hover:underline";
const GITHUB_RUN_URL = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+$/;

type Attempt = MonitorSnapshot["attempts"][number];
type Failure = MonitorSnapshot["failures"][number];

const roleTitle = (role: string) => (isCrewRoleId(role) ? roleById(role).title : role);
const taskHref = (id: number) => `/studio/tasks?task=${id}#task-detail`;
/** Gom lượt cùng vai, giữ thứ tự mới nhất trước như dữ liệu gốc. */
function groupByRole(attempts: Attempt[]) {
  const groups = new Map<string, Attempt[]>();
  for (const attempt of attempts) groups.set(attempt.role, [...(groups.get(attempt.role) ?? []), attempt]);
  return [...groups].map(([role, items]) => ({ role, attempts: items }));
}
const attemptHref = (attempt: Attempt) => (isCrewRoleId(attempt.role) ? `/studio/crew?role=${attempt.role}&tab=execution&run=${attempt.id}` : null);

/** Một ô số trên dải trạng thái; tone đỏ khi có việc cần xử lý. */
function Stat({ label, value, hint, alert, children }: { label: string; value: string; hint?: string; alert?: boolean; children?: React.ReactNode }) {
  return (
    <div className={`${PANEL} min-w-0 px-4 py-3 ${alert ? "border-red-400/40 bg-red-500/[0.06]" : ""}`}>
      <p className="text-sm text-muted">{label}</p>
      <p className={`mt-0.5 text-2xl font-semibold tabular-nums ${alert ? "text-red-300" : ""}`}>{value}</p>
      {hint && <p className="truncate text-sm text-muted" title={hint}>{hint}</p>}
      {children}
    </div>
  );
}

/** Thanh 7 cột nhỏ cho lượt gọi AI theo ngày; ngày chưa có số để trống. */
function Spark({ series }: { series: MonitorSnapshot["dailyCalls"] }) {
  const peak = Math.max(1, ...series.map((point) => point.value ?? 0));
  return (
    <div className="mt-1.5 flex h-5 items-end gap-0.5" role="img" aria-label={`Lượt gọi AI 7 ngày: ${series.map((p) => p.value ?? 0).join(", ")}`}>
      {series.map((point) => (
        <span key={point.day} title={`${point.day}: ${point.value ?? "—"}`} className="flex-1 rounded-[1px] bg-cyan-400/60" style={{ height: `${Math.max(8, ((point.value ?? 0) / peak) * 100)}%`, opacity: point.value === null ? 0.2 : 1 }} />
      ))}
    </div>
  );
}

async function GpuStat() {
  "use cache";
  cacheLife("minutes");
  const quota = await fetchKaggleGpuQuota();
  if (!quota) return <Stat label="GPU Kaggle" value="—" hint="Chưa đọc được hạn mức" />;
  const used = quota.usedSeconds / SECONDS_PER_HOUR;
  const total = quota.totalSeconds / SECONDS_PER_HOUR;
  const ratio = total > 0 ? used / total : 0;
  const percentUsed = ratio * PERCENT_SCALE;
  const isAlarm = isQuotaAlarm(percentUsed);

  return (
    <Stat label="GPU Kaggle tuần này" value={`${used.toFixed(1)}/${total.toFixed(0)} giờ`} hint={`Kỳ mới ${formatTime(quota.refreshAt)}`} alert={isAlarm}>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded bg-white/10"><div className={`h-full ${isAlarm ? "bg-red-400" : "bg-cyan-400"}`} style={{ width: `${Math.min(PERCENT_SCALE, percentUsed)}%` }} /></div>
    </Stat>
  );
}

type ActiveWorker = MonitorSnapshot["active"][number];

/** Dòng "đang ở bước nào, bao lâu chưa nhích" của video đang dựng; quá ngưỡng thì tô giọng cảnh báo. Không có bước chạy thì không hiện. */
function RenderStageLine({ worker }: { worker: ActiveWorker }) {
  if (worker.uploadStatus === "uploading" || !worker.stage) return null;
  const { step, idleMinutes } = worker.stage;
  const stalled = idleMinutes >= RENDER_IDLE_WARN_MINUTES;
  const tone = stalled ? "text-amber-300" : "text-muted";
  return <p className={`truncate text-sm ${tone}`} role={stalled ? "status" : undefined}>
    {stalled && "Nghi kẹt · "}Bước {TITLES[step as NodeId] ?? step} · chưa nhích {idleMinutes} phút
  </p>;
}

/** Video đang dựng/đăng và lượt đoàn phim đang chạy, gộp một danh sách. */
function RunningList({ monitor }: { monitor: MonitorSnapshot }) {
  const running = monitor.attempts.filter((attempt) => attempt.status === "running");
  const empty = !monitor.active.length && !running.length;
  return (
    <section className={`${PANEL} flex min-h-0 flex-col`}>
      <header className="flex items-baseline justify-between border-b border-white/10 px-4 py-2.5">
        <h2 className="text-xl font-bold">Đang chạy <span className="text-muted">{monitor.active.length + running.length}</span></h2>
        <Link href="/studio/tasks" className={LINK}>Lịch sử việc</Link>
      </header>
      {empty && <p className="px-4 py-6 text-base text-muted">Không có việc nào đang chạy.</p>}
      <ul className="max-h-[18rem] divide-y divide-white/5 overflow-y-auto">
        {monitor.active.map((worker) => (
          <li key={`v${worker.id}`} className="px-4 py-3 text-base">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <span className={`${BADGE_BASE} shrink-0 text-center ${worker.uploadStatus === "uploading" ? TONE_WAIT : TONE_RUN}`}>{worker.uploadStatus === "uploading" ? "Đang đăng" : "Đang dựng"}</span>
              <Link href={taskHref(worker.id)} title={worker.title} className="min-w-0 flex-1 basis-40 truncate font-medium hover:underline">{worker.title}</Link>
              {worker.runUrl && GITHUB_RUN_URL.test(worker.runUrl) && <a href={worker.runUrl} className={`${LINK} shrink-0`}>GitHub</a>}
              <time className="shrink-0 text-right text-sm tabular-nums text-muted" title="Lần ghi DB gần nhất" dateTime={worker.updatedAt.toISOString()}>{formatTime(worker.updatedAt.toISOString())}</time>
            </div>
            <RenderStageLine worker={worker} />
            {worker.kaggle && <p className="truncate text-sm text-muted">Kaggle · {GPU_STAGES[worker.kaggle.stage]} · {worker.kaggle.done}/{worker.kaggle.total} clip</p>}
            {worker.errors.map(({ step, error }) => <p key={step} className="line-clamp-1 text-sm text-red-300/90" title={`${step} · ${error}`}>{step} · {error}</p>)}
          </li>
        ))}
        {groupByRole(running).map(({ role, attempts }) => {
          const latest = attempts[0]!;
          const href = attemptHref(latest);
          const videoIds = [...new Set(attempts.flatMap((attempt) => attempt.videoId ?? []))];
          return (
            <li key={`r${role}`} className="px-4 py-3 text-base">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <span className={`${BADGE_BASE} shrink-0 text-center ${TONE_RUN}`}>Đoàn phim</span>
                <span className="min-w-0 flex-1 basis-40 truncate font-medium">{roleTitle(role)}{attempts.length > 1 && <span className="text-muted"> × {attempts.length} lượt</span>}</span>
                {href && <Link href={href} className={`${LINK} shrink-0`}>Xem</Link>}
                {latest.startedAt && <time className="shrink-0 text-right text-sm tabular-nums text-muted" title="Lượt mới nhất bắt đầu" dateTime={latest.startedAt.toISOString()}>{formatTime(latest.startedAt.toISOString())}</time>}
              </div>
              {videoIds.length > 0 && <p className="truncate text-sm text-muted">Video {videoIds.map((id, index) => <span key={id}>{index > 0 && ", "}<Link href={taskHref(id)} className="hover:underline">#{id}</Link></span>)}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

type ProblemItem = { key: string; label: string; href: string | null; at: Date | null };
type ProblemGroup = { key: string; kind: string; tone: string; reason: string; items: ProblemItem[]; at: Date | null };

/** Gom video lỗi và lượt đoàn phim lỗi theo cùng lý do; nhóm mới nhất lên đầu. */
function groupProblems(failures: Failure[], attempts: Attempt[]): ProblemGroup[] {
  const groups = new Map<string, ProblemGroup>();
  const add = (kind: string, tone: string, reason: string, item: ProblemItem) => {
    const key = `${kind}|${reason}`;
    const group = groups.get(key) ?? { key, kind, tone, reason, items: [], at: null };
    group.items.push(item);
    if (item.at && (!group.at || item.at > group.at)) group.at = item.at;
    groups.set(key, group);
  };
  for (const failure of failures) {
    add(failure.error ? "Video lỗi" : "Đăng lỗi", TONE_ERROR, failure.error ?? failure.uploadError ?? "Không rõ lý do",
      { key: `v${failure.id}`, label: `#${failure.id} ${failure.title}`, href: taskHref(failure.id), at: failure.updatedAt });
  }
  for (const attempt of attempts.filter((item) => item.status !== "running")) {
    add(`${roleTitle(attempt.role)}`, attempt.status === "failed" ? TONE_ERROR : TONE_WAIT, attempt.summary ?? (ATTEMPT_STATE_LABELS[attempt.status] ?? attempt.status),
      { key: `a${attempt.id}`, label: attempt.videoId !== null ? `#${attempt.videoId} lượt ${attempt.attempt}` : `lượt ${attempt.attempt}`, href: attemptHref(attempt), at: attempt.finishedAt ?? attempt.startedAt });
  }
  return [...groups.values()].sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0));
}

/** Mỗi dòng là một lý do lỗi, kèm các video/lượt dính lỗi đó. */
function ProblemList({ groups, total }: { groups: ProblemGroup[]; total: number }) {
  return (
    <section className={`${PANEL} flex min-h-0 flex-col ${total ? "border-red-400/30" : ""}`}>
      <header className="flex items-baseline justify-between border-b border-white/10 px-4 py-2.5">
        <h2 className="text-xl font-bold">Lỗi cần xử lý <span className={total ? "text-red-300" : "text-muted"}>{total}</span></h2>
        {groups.length > 0 && <span className="text-sm text-muted">{groups.length} lý do</span>}
      </header>
      {!total && <p className="px-4 py-6 text-base text-muted">Không có lỗi.</p>}
      <ul className="max-h-[18rem] divide-y divide-white/5 overflow-y-auto">
        {groups.map((group) => (
          <li key={group.key} className="px-4 py-3 text-base">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <span className={`${BADGE_BASE} max-w-full shrink-0 truncate text-center ${group.tone}`} title={group.kind}>{group.kind}</span>
              <span className="min-w-0 flex-1 basis-40 truncate text-red-200/90" title={group.reason}>{group.reason}</span>
              <span className="shrink-0 text-sm tabular-nums text-muted">×{group.items.length}</span>
              {group.at && <time className="shrink-0 text-right text-sm tabular-nums text-muted" dateTime={group.at.toISOString()}>{formatTime(group.at.toISOString())}</time>}
            </div>
            <p className="truncate text-sm text-muted">
              {group.items.map((item, index) => (
                <span key={item.key}>{index > 0 && " · "}{item.href ? <Link href={item.href} className="hover:text-zinc-200 hover:underline" title={item.label}>{item.label}</Link> : item.label}</span>
              ))}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Hàng đợi video thành một thanh xếp chồng + chú thích bấm sang trang Video. */
function QueueBar({ monitor }: { monitor: MonitorSnapshot }) {
  const total = monitor.renderCounts.reduce((sum, row) => sum + row.total, 0);
  return (
    <section className={`${PANEL} space-y-2 p-4`}>
      <header className="flex items-baseline justify-between"><h2 className="text-xl font-bold">Hàng đợi video <span className="text-muted">{total}</span></h2><Link href="/videos" className={LINK}>Mở Video</Link></header>
      {total === 0 ? <p className="text-sm text-muted">Trống.</p> : (
        <>
          <div className="flex h-2 overflow-hidden rounded bg-white/5">
            {monitor.renderCounts.map(({ status, total: n }) => <div key={status} title={`${pipelineStatusLabels[status][0]}: ${n}`} className={STATUS_BAR[status] ?? "bg-white/30"} style={{ width: `${(n / total) * 100}%` }} />)}
          </div>
          <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
            {monitor.renderCounts.map(({ status, total: n }) => (
              <li key={status} className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${STATUS_BAR[status] ?? "bg-white/30"}`} />{pipelineStatusLabels[status][0]} <span className="tabular-nums text-muted">{n}</span></li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** CLI đo được thành chấm trạng thái; lượt gọi theo model gập lại. */
function Providers({ monitor }: { monitor: MonitorSnapshot }) {
  const measured = PROVIDERS.filter((provider) => provider.cli && monitor.cli[provider.id]);
  const limited = monitor.usage.filter((usage) => usage.limited);
  return (
    <section className={`${PANEL} space-y-2 p-4`}>
      <h2 className="text-xl font-bold">Nhà cung cấp AI</h2>
      {!measured.length && <p className="text-sm text-muted">Chưa đo CLI nào.</p>}
      <ul className="flex flex-wrap gap-1.5">
        {measured.map(({ id, label }) => {
          const result = monitor.cli[id]!;
          return (
            <li key={id} title={[result.error, formatTime(result.at)].filter(Boolean).join(" · ")} className={`${BADGE_BASE} flex items-center gap-1.5 bg-white/5`}>
              <span className={`h-1.5 w-1.5 rounded-full ${result.ok ? "bg-emerald-400" : "bg-red-400"}`} />{label}
            </li>
          );
        })}
      </ul>
      {limited.length > 0 && <p className="text-sm text-red-300">Chạm giới hạn: {limited.map((usage) => usage.model).join(", ")}</p>}
      {monitor.usage.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted hover:text-zinc-200">Lượt gọi theo model ({monitor.usage.length})</summary>
          <ul className="mt-1 max-h-32 divide-y divide-white/5 overflow-y-auto">
            {monitor.usage.map((usage) => (
              <li key={usage.model} className="flex justify-between gap-2 py-0.5"><span className="truncate">{usage.model}</span><span className={usage.limited ? "text-red-300" : "text-muted"}>{usage.calls}</span></li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

/** Hạn mức AI gói: chỉ dòng đã đo/xác minh; phần chưa đo gom một dòng. */
async function AiQuota() {
  const providers = await cachedLimits();
  const known = providers.filter((p) => p.source === "api" || p.source === "measured");
  const unknown = providers.filter((p) => !known.includes(p));
  return (
    <section className={`${PANEL} p-4`}>
      <h2 className="text-xl font-bold">Hạn mức AI</h2>
      <ul className="mt-1 max-h-32 divide-y divide-white/5 overflow-y-auto text-sm">
        {known.map((p) => (
          <li key={p.id} className="flex items-baseline justify-between gap-3 py-1" title={p.note ?? undefined}>
            <span className="min-w-0 truncate text-zinc-200">{p.name}</span>
            <span className="shrink-0 text-right text-muted">{p.windows.map((w) => `${w.label} · ${quotaBalance(p.source, w) ?? "chưa đo"}`).join(" · ")}</span>
          </li>
        ))}
      </ul>
      {unknown.length > 0 && <p className="mt-1 truncate text-sm text-muted" title={unknown.map((p) => p.name).join(", ")}>Chưa đo: {unknown.map((p) => p.name).join(", ")}</p>}
    </section>
  );
}

async function MonitorContent() {
  await connection();
  const monitor = await loadStudioMonitor();
  const problemGroups = groupProblems(monitor.failures, monitor.attempts);
  const problemTotal = problemGroups.reduce((sum, group) => sum + group.items.length, 0);
  const runningCrew = monitor.attempts.filter((attempt) => attempt.status === "running").length;
  const rendering = monitor.active.filter((worker) => worker.uploadStatus !== "uploading").length;
  const todayCalls = monitor.dailyCalls.at(-1)?.value ?? 0;
  const limitedModels = monitor.usage.filter((usage) => usage.limited).length;
  return (
    <div className="page-wrap space-y-4">
      <PageHeader title="Tình trạng" backHref="/studio" action={<StudioTelemetry view="monitor" fingerprint={snapshotFingerprint(monitor)} />} />
      <p className="text-base text-muted">Đang chạy gì, hỏng gì, còn bao nhiêu lượt.</p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Đang chạy" value={String(monitor.active.length + runningCrew)} hint={`${rendering} dựng · ${monitor.active.length - rendering} đăng · ${runningCrew} đoàn phim`} />
        <Stat label="Lỗi cần xử lý" value={String(problemTotal)} hint={`${monitor.failures.length} video · ${problemTotal - monitor.failures.length} lượt đoàn phim · ${problemGroups.length} lý do`} alert={problemTotal > 0} />
        <Suspense fallback={<Stat label="GPU Kaggle" value="…" />}><GpuStat /></Suspense>
        <Stat label="Lượt AI hôm nay" value={String(todayCalls)} hint={limitedModels ? `${limitedModels} model chạm giới hạn` : "Không model nào chạm giới hạn"} alert={limitedModels > 0}>
          <Spark series={monitor.dailyCalls} />
        </Stat>
      </div>
      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-2">
        <RunningList monitor={monitor} />
        <ProblemList groups={problemGroups} total={problemTotal} />
      </div>
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-3">
        <QueueBar monitor={monitor} />
        <Providers monitor={monitor} />
        <Suspense fallback={<section className={`${PANEL} p-4 text-sm text-muted`}>Đang đọc hạn mức AI…</section>}><AiQuota /></Suspense>
      </div>
    </div>
  );
}

/** Một màn hình: số tổng trên cùng, việc đang chạy + lỗi ở giữa, hàng đợi và hạn mức ở dưới. */
export default function MonitorPage() {
  return (
    <Suspense fallback={<PageHeader title="Tình trạng" backHref="/studio" />}>
      <MonitorContent />
    </Suspense>
  );
}
