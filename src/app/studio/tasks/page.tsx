import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { inspectorHref, workflowRunLink } from "@/components/crew/workforce-inspector-model";
import { PageHeader } from "@/components/page-header";
import { StudioTelemetry } from "@/components/studio-telemetry";
import { isCrewRoleId, roleById } from "@/lib/crew/roster";
import { formatTime, STATUS_LABEL } from "@/lib/flow/model";
import { ATTEMPT_STATE_LABELS, parseStudioTaskId, TASK_STATE_LABELS, type TaskState } from "@/lib/studio/task-state";
import { loadTaskBoard, snapshotFingerprint, type TaskBoard } from "@/lib/studio/telemetry";

type Task = TaskBoard["tasks"][number];

const TASK_STATES = Object.keys(TASK_STATE_LABELS) as TaskState[];
const TASK_STYLE: Record<TaskState, string> = {
  QUEUED: "border-zinc-500/60",
  BLOCKED: "border-orange-500/70",
  RUNNING: "border-sky-500/70",
  REVIEW: "border-amber-500/70",
  RETRYING: "border-violet-500/70",
  FAILED: "border-red-500/70",
  COMPLETED: "border-emerald-500/70",
  CANCELLED: "border-zinc-500/30",
};
const DEPENDENCY_LABEL = { done: "Hoàn tất", skip: "Bỏ qua", error: "Thất bại", run: "Đang chạy", wait: "Đang chờ" };

function TaskCard({ task }: { task: Task }) {
  return (
    <li className="rounded-xl border border-border bg-black/15 p-3">
      <Link href={`/studio/tasks?task=${task.id}#task-detail`} className="line-clamp-2 break-words text-sm font-medium hover:underline">{task.title}</Link>
      <p className="mt-2 text-xs text-muted">#{task.id} · {task.channel === "lich-su" ? "Lịch sử" : "Chuyện đời"}</p>
      <p className="mt-1 text-xs text-muted">{STATUS_LABEL[task.status][0]}{task.uploadStatus === "failed" && " · Đăng lỗi"}</p>
      {(task.uploadError || task.error) && <p className="mt-2 line-clamp-2 break-words text-xs text-danger">{task.uploadError || task.error}</p>}
    </li>
  );
}

const JOB_TONE: Partial<Record<string, string>> = {
  failed: "bg-red-500/15 text-red-300", returned: "bg-amber-500/15 text-amber-300", running: "bg-cyan-500/15 text-cyan-300",
  done: "bg-emerald-500/10 text-emerald-300", skipped: "bg-white/5 text-muted", queued: "bg-white/5 text-zinc-300",
};

function AttemptResult({ role, id, videoId }: { role: string; id: number; videoId: number | null }) {
  if (!isCrewRoleId(role)) return null;
  const query = new URLSearchParams();
  if (videoId !== null) query.set("video", String(videoId));
  return <Link href={inspectorHref(query, { role, runId: id, tab: "io" })} aria-label={`Xem kết quả lượt #${id}`} className="shrink-0 text-xs font-medium text-gold hover:underline">
    Kết quả
  </Link>;
}

function TaskDetails({ detail, older }: { detail: NonNullable<TaskBoard["detail"]>; older: boolean }) {
  const { task, attempts, dependencies } = detail;
  return (
    <section id="task-detail" className="min-w-0 space-y-4 rounded-xl border border-border bg-surface-1 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><p className="text-xs text-muted">#{task.id} · {TASK_STATE_LABELS[task.state]}</p>
          <h2 className="mt-1 text-xl font-semibold">{task.title}</h2></div>
        <div className="flex flex-wrap gap-3 text-sm">
          <Link href={`/videos/${task.id}`} className="text-gold underline">Quy trình video</Link>
          <Link href="/studio/tasks" className="text-muted underline">Tất cả công việc</Link>
        </div>
      </div>
      {task.error && <p className="break-words text-sm text-danger">Pipeline · {task.error}</p>}
      {task.uploadError && <p className="break-words text-sm text-danger">Đăng YouTube · {task.uploadError}</p>}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="order-last min-w-0 rounded-lg bg-surface-2 p-3">
          <h3 className="text-sm font-semibold">Phụ thuộc có tiến độ</h3>
          {!dependencies.length && <p className="mt-2 text-sm text-muted">Chưa có hai bước liên quan cùng ghi tiến độ cho video này.</p>}
          <ul className="mt-1 divide-y divide-border">
            {dependencies.map(({ source, target, label, state }) => (
              <li key={`${source}:${target}`} className="flex flex-wrap justify-between gap-1 py-2 text-xs">
                {label}<span className="text-muted">{DEPENDENCY_LABEL[state] ?? "Chưa rõ"}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="text-sm font-semibold">Lịch sử thực hiện</h3>
          <p className="mt-1 text-xs text-muted">Mới nhất trước · Giờ Việt Nam</p>
          {!attempts.length && <p className="mt-2 text-sm text-muted">Chưa ghi nhận lượt thực hiện.</p>}
          <ol className="mt-1 divide-y divide-border">
            {attempts.map((attempt) => (
              <li key={attempt.id} className="min-w-0 space-y-2 py-3 text-sm">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <strong>{isCrewRoleId(attempt.role) ? roleById(attempt.role).title : attempt.role}</strong>
                  <span className="text-muted">Lượt {attempt.attempt}</span>
                  <span className="ml-auto rounded border border-border px-2 py-0.5 text-xs">{ATTEMPT_STATE_LABELS[attempt.status] ?? attempt.status}</span>
                </div>
                <p className="text-xs text-muted">{attempt.model ?? "Chưa ghi model"}{attempt.startedAt && <> · <time dateTime={attempt.startedAt.toISOString()}>{formatTime(attempt.startedAt.toISOString())}</time></>}</p>
                {attempt.finishedAt && <p className="text-xs text-muted">Kết thúc {formatTime(attempt.finishedAt.toISOString())}</p>}
                {attempt.summary && <p className="break-words text-sm">{attempt.summary}</p>}
                <div className="flex flex-wrap gap-4">
                  <AttemptResult role={attempt.role} id={attempt.id} videoId={task.id} />
                  {workflowRunLink(attempt.runUrl) && <a className="text-xs text-muted underline" href={attempt.runUrl!}>Nhật ký lần chạy</a>}
                </div>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-4 text-sm text-gold underline">
            {older && <Link href={`/studio/tasks?task=${task.id}#task-detail`}>Về lượt mới nhất</Link>}
            {detail.nextCursor && <Link href={`/studio/tasks?task=${task.id}&before=${detail.nextCursor}#task-detail`}>Xem lượt cũ hơn</Link>}
          </div>
        </div>
      </div>
    </section>
  );
}

type CrewJobPageProps = Pick<TaskBoard, "jobs" | "nextJobCursor"> & {
  isLatest: boolean;
};

function CrewJobPage({ jobs, nextJobCursor, isLatest }: CrewJobPageProps) {
  return (
    <section className="glass space-y-3 rounded-xl p-4" id="crew-jobs">
      <h2 className="text-sm font-semibold text-zinc-300">Lượt việc gần đây</h2>
      {!jobs.length && <p className="text-sm text-muted">Không có lượt việc trong trang này.</p>}
      <ul className="divide-y divide-border">
        {jobs.map((job) => {
          const bad = job.status === "failed" || job.status === "returned";
          return (
            <li key={job.id} className="py-2.5 text-sm">
              <div className="flex min-w-0 items-center gap-3">
                <span className={`w-20 shrink-0 rounded px-1.5 py-0.5 text-center text-xs font-medium ${JOB_TONE[job.status] ?? "bg-white/5 text-muted"}`}>
                  {ATTEMPT_STATE_LABELS[job.status] ?? job.status}
                </span>
                <span className="w-28 shrink-0 truncate font-medium">{isCrewRoleId(job.role) ? roleById(job.role).title : job.role}</span>
                <span className="min-w-0 flex-1 truncate text-zinc-300" title={job.episode ?? job.project ?? undefined}>
                  {job.episode ? `${job.project ?? ""} · Tập ${job.episodeNumber} · ${job.episode}` : job.project ?? <span className="text-muted">Chưa ghi dự án</span>}
                </span>
                {job.videoId !== null && <Link href={`/studio/tasks?task=${job.videoId}#task-detail`} className="hidden shrink-0 text-xs text-muted hover:text-foreground sm:inline">#{job.videoId}</Link>}
                <AttemptResult role={job.role} id={job.id} videoId={job.videoId} />
                {job.startedAt && <time className="w-24 shrink-0 text-right text-xs tabular-nums text-muted" dateTime={job.startedAt.toISOString()}>{formatTime(job.startedAt.toISOString())}</time>}
              </div>
              {job.summary && <p title={job.summary} className={`mt-1 line-clamp-1 break-words pl-[calc(5rem+0.75rem)] text-xs ${bad ? "text-red-300/90" : "text-muted"}`}>{job.summary}</p>}
            </li>
          );
        })}
      </ul>
      {(!isLatest || nextJobCursor !== undefined) && (
        <nav aria-label="Trang việc của đoàn phim" className="flex flex-wrap gap-3 border-t border-border pt-3 text-sm">
          {!isLatest && <Link href="/studio/tasks#crew-jobs" className="text-gold underline">Về việc mới nhất</Link>}
          {nextJobCursor !== undefined && <Link href={`/studio/tasks?before=${nextJobCursor}#crew-jobs`} className="text-gold underline">Xem việc cũ hơn</Link>}
        </nav>
      )}
    </section>
  );
}

async function TaskBoardContent({ searchParams }: Pick<PageProps<"/studio/tasks">, "searchParams">) {
  await connection();
  const { task, before } = await searchParams;
  const taskId = parseStudioTaskId(task);
  const beforeJobId = parseStudioTaskId(before);
  const board = await loadTaskBoard({ taskId, beforeJobId });
  if (taskId !== undefined) return <div className="space-y-4">
    <PageHeader title="Lịch sử thực hiện" description={`Video #${taskId}`}
      actions={<StudioTelemetry view="tasks" taskId={taskId} beforeJobId={beforeJobId} fingerprint={snapshotFingerprint(board)} />} />
    {board.detail ? <TaskDetails detail={board.detail} older={beforeJobId !== undefined} /> : <p>Không tìm thấy video #{taskId}.</p>}
  </div>;
  return (
    <div className="space-y-5">
      <PageHeader title="Lịch sử việc" description="Mỗi lượt AI đã chạy, mới nhất trước — rê chuột vào dòng lỗi để xem đủ."
        actions={<StudioTelemetry view="tasks" taskId={taskId} beforeJobId={beforeJobId} fingerprint={snapshotFingerprint(board)} />} />
      <CrewJobPage jobs={board.jobs} nextJobCursor={board.nextJobCursor} isLatest={beforeJobId === undefined} />
      <div className="space-y-3">
        <div><h2 className="text-lg font-semibold">Trạng thái video</h2>
          <p className="mt-1 text-xs text-muted">Tối đa {board.limit} video, ưu tiên việc đang mở.</p></div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {TASK_STATES.map((state) => {
          const tasks = board.tasks.filter((task) => task.state === state);
          return (
            <section key={state} className={`glass min-w-0 rounded-xl border-t-2 p-3 ${TASK_STYLE[state]}`}>
              <h2 className="flex items-baseline justify-between gap-2 text-sm font-semibold">
                {TASK_STATE_LABELS[state]}<span className="tabular-nums text-muted">{state === "CANCELLED" ? "—" : tasks.length}</span>
              </h2>
              {state === "CANCELLED" && <p className="mt-2 text-xs text-muted">Pipeline chưa lưu sự kiện hủy.</p>}
              {state !== "CANCELLED" && tasks.length === 0 && <p className="mt-2 text-xs text-muted">Không có trong danh sách này.</p>}
              <ul className="mt-3 max-h-96 space-y-2 overflow-y-auto">{tasks.map((task) => <TaskCard key={task.id} task={task} />)}</ul>
            </section>
          );
        })}
        </div>
      </div>
    </div>
  );
}

/** Recent production tasks with drill-down to persisted attempts and progress dependencies. */
export default function TaskManagerPage({ searchParams }: PageProps<"/studio/tasks">) {
  return (
    <Suspense fallback={<PageHeader title="Task Manager" description="Đang đọc công việc…" />}>
      <TaskBoardContent searchParams={searchParams} />
    </Suspense>
  );
}
