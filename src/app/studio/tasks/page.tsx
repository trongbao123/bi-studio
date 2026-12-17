import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { inspectorHref, workflowRunLink } from "@/components/crew/workforce-inspector-model";
import { PageHeader } from "@/components/ui/page-header";
import { WriteProgressPanel } from "@/components/write-progress-panel";
import { StudioTelemetry } from "@/components/studio-telemetry";
import { isCrewRoleId, roleById } from "@/lib/crew/roster";
import { formatTime, STATUS_LABEL } from "@/lib/flow/model";
import { ATTEMPT_STATE_LABELS, parseStudioTaskId, TASK_STATE_LABELS, type TaskState } from "@/lib/studio/task-state";
import { BADGE_BASE, TONE_DONE, TONE_ERROR, TONE_NEUTRAL, TONE_RUN, TONE_WAIT } from "@/lib/studio/ops-status-tone";
import { loadTaskBoard, snapshotFingerprint, type TaskBoard } from "@/lib/studio/telemetry";

type Task = TaskBoard["tasks"][number];

const TASK_STATES = Object.keys(TASK_STATE_LABELS).filter((state) => state !== "CANCELLED") as TaskState[];
const TASK_TONE: Record<TaskState, string> = {
  QUEUED: TONE_NEUTRAL, BLOCKED: TONE_WAIT, RUNNING: TONE_RUN, REVIEW: TONE_WAIT,
  RETRYING: TONE_RUN, FAILED: TONE_ERROR, COMPLETED: TONE_DONE, CANCELLED: TONE_NEUTRAL,
};
const DEPENDENCY_LABEL = { done: "Hoàn tất", skip: "Bỏ qua", error: "Thất bại", run: "Đang chạy", wait: "Đang chờ" };

function TaskRow({ task }: { task: Task }) {
  const problem = task.uploadError || task.error;
  return (
    <li className="py-3 text-base">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <span className={`${BADGE_BASE} shrink-0 text-center ${TASK_TONE[task.state]}`}>{TASK_STATE_LABELS[task.state]}</span>
        <Link href={`/studio/tasks?task=${task.id}#task-detail`} title={task.title} className="inline-flex min-h-11 min-w-0 flex-1 basis-40 items-center truncate font-medium hover:underline">{task.title}</Link>
        <span className="shrink-0 text-sm text-muted">#{task.id} · {task.channel === "lich-su" ? "Lịch sử" : "Chuyện đời"}</span>
        <span className="shrink-0 truncate text-sm text-muted">{STATUS_LABEL[task.status][0]}{task.uploadStatus === "failed" && " · Đăng lỗi"}</span>
      </div>
      {problem && <p className="mt-1 line-clamp-2 text-sm text-red-300/90 max-sm:pl-0" title={problem}>{problem}</p>}
    </li>
  );
}

const JOB_TONE: Partial<Record<string, string>> = {
  failed: TONE_ERROR, returned: TONE_WAIT, running: TONE_RUN, done: TONE_DONE, skipped: TONE_NEUTRAL, queued: TONE_NEUTRAL,
};

function AttemptResult({ role, id, videoId }: { role: string; id: number; videoId: number | null }) {
  if (!isCrewRoleId(role)) return null;
  const query = new URLSearchParams();
  if (videoId !== null) query.set("video", String(videoId));
  return <Link href={inspectorHref(query, { role, runId: id, tab: "io" })} aria-label={`Xem kết quả lượt #${id}`} className="inline-flex min-h-11 shrink-0 items-center text-sm font-medium text-gold hover:underline">
    Kết quả
  </Link>;
}

function TaskDetails({ detail, older }: { detail: NonNullable<TaskBoard["detail"]>; older: boolean }) {
  const { task, attempts, dependencies } = detail;
  return (
    <section id="task-detail" className="min-w-0 space-y-4 glass rounded-2xl p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><p className="text-sm text-muted">#{task.id} · {TASK_STATE_LABELS[task.state]}</p>
          <h2 className="mt-1 text-lg font-semibold">{task.title}</h2></div>
        <Link href={`/videos/${task.id}`} className="btn-secondary inline-flex min-h-12 items-center">Quy trình video</Link>
      </div>
      {task.error && <p className="break-words text-sm text-danger">Pipeline · {task.error}</p>}
      {task.uploadError && <p className="break-words text-sm text-danger">Đăng YouTube · {task.uploadError}</p>}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="order-last min-w-0 rounded-lg bg-surface-2 p-3">
          <h3 className="text-lg font-bold">Phụ thuộc có tiến độ</h3>
          {!dependencies.length && <p className="mt-2 text-sm text-muted">Chưa có bước nào ghi tiến độ.</p>}
          <ul className="mt-1 divide-y divide-white/10">
            {dependencies.map(({ source, target, label, state }) => (
              <li key={`${source}:${target}`} className="flex flex-wrap justify-between gap-1 py-2 text-sm">
                {label}<span className="text-muted">{DEPENDENCY_LABEL[state] ?? "Chưa rõ"}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="text-lg font-bold">Lịch sử thực hiện</h3>
          <p className="mt-1 text-sm text-muted">Mới nhất trước · Giờ Việt Nam</p>
          {!attempts.length && <p className="mt-2 text-sm text-muted">Chưa có lượt thực hiện.</p>}
          <ol className="mt-1 divide-y divide-white/10">
            {attempts.map((attempt) => (
              <li key={attempt.id} className="min-w-0 py-3 text-base">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <strong className="min-w-0 truncate font-medium">{isCrewRoleId(attempt.role) ? roleById(attempt.role).title : attempt.role}</strong>
                  <span className="shrink-0 text-sm text-muted">Lượt {attempt.attempt}</span>
                  {attempt.startedAt && <time className="ml-auto shrink-0 text-sm tabular-nums text-muted" dateTime={attempt.startedAt.toISOString()} title={attempt.finishedAt ? `Kết thúc ${formatTime(attempt.finishedAt.toISOString())}` : undefined}>{formatTime(attempt.startedAt.toISOString())}</time>}
                  <span className={`${BADGE_BASE} shrink-0 ${JOB_TONE[attempt.status] ?? TONE_NEUTRAL}`}>{ATTEMPT_STATE_LABELS[attempt.status] ?? attempt.status}</span>
                </div>
                {(attempt.model || attempt.summary) && <p className="line-clamp-1 text-sm text-muted" title={attempt.summary ?? undefined}>{[attempt.model, attempt.summary].filter(Boolean).join(" · ")}</p>}
                <div className="flex flex-wrap gap-3">
                  <AttemptResult role={attempt.role} id={attempt.id} videoId={task.id} />
                  {workflowRunLink(attempt.runUrl) && <a className="text-sm text-gold hover:underline" href={attempt.runUrl!}>Nhật ký lần chạy</a>}
                </div>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-x-4 pt-2 text-base text-gold [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:hover:underline">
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
    <section className="glass rounded-2xl px-4 py-2" id="crew-jobs" aria-label="Lượt việc gần đây">
      {!jobs.length && <p className="py-3 text-sm text-muted">Không có lượt việc trong trang này.</p>}
      <ul className="divide-y divide-white/10">
        {jobs.map((job) => {
          const bad = job.status === "failed" || job.status === "returned";
          return (
            <li key={job.id} className="py-3 text-base">
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <span className={`w-20 shrink-0 rounded px-1.5 py-0.5 text-center text-sm font-medium ${JOB_TONE[job.status] ?? "bg-white/5 text-muted"}`}>
                  {ATTEMPT_STATE_LABELS[job.status] ?? job.status}
                </span>
                <span className="shrink-0 truncate font-medium">{isCrewRoleId(job.role) ? roleById(job.role).title : job.role}</span>
                <span className="min-w-0 flex-1 basis-40 truncate text-zinc-300" title={job.episode ?? job.project ?? undefined}>
                  {job.episode ? `${job.project ?? ""} · Tập ${job.episodeNumber} · ${job.episode}` : job.project}
                </span>
                {job.videoId !== null && <Link href={`/studio/tasks?task=${job.videoId}#task-detail`} className="inline-flex min-h-11 shrink-0 items-center text-sm text-gold hover:underline">#{job.videoId}</Link>}
                <AttemptResult role={job.role} id={job.id} videoId={job.videoId} />
                {job.startedAt && <time className="shrink-0 text-sm tabular-nums text-muted" dateTime={job.startedAt.toISOString()}>{formatTime(job.startedAt.toISOString())}</time>}
              </div>
              {job.summary && <p title={job.summary} className={`mt-1 line-clamp-2 break-words text-sm ${bad ? "text-red-300/90" : "text-muted"}`}>{job.summary}</p>}
            </li>
          );
        })}
      </ul>
      {(!isLatest || nextJobCursor !== undefined) && (
        <nav aria-label="Trang việc của đoàn phim" className="flex flex-wrap gap-x-4 border-t border-white/10 text-base text-gold [&_a]:inline-flex [&_a]:min-h-12 [&_a]:items-center">
          {!isLatest && <Link href="/studio/tasks#crew-jobs" className="hover:underline">Về việc mới nhất</Link>}
          {nextJobCursor !== undefined && <Link href={`/studio/tasks?before=${nextJobCursor}#crew-jobs`} className="hover:underline">Xem việc cũ hơn</Link>}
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
  if (taskId !== undefined) return <div className="page-wrap space-y-4">
    <PageHeader title={`Lịch sử video #${taskId}`} backHref="/studio/tasks"
      action={<StudioTelemetry view="tasks" taskId={taskId} beforeJobId={beforeJobId} fingerprint={snapshotFingerprint(board)} />} />
    {board.detail ? <TaskDetails detail={board.detail} older={beforeJobId !== undefined} /> : <p className="glass rounded-2xl p-4 text-base text-muted">Không tìm thấy video #{taskId}. Kiểm tra lại mã hoặc mở danh sách video.</p>}
  </div>;

  return ( // clean-scan-allow: JSX trả về có sẵn, chỉ thêm một phần tử WriteProgressPanel.
    <div className="page-wrap space-y-4">
      <PageHeader title="Lịch sử việc" backHref="/studio"
        action={<StudioTelemetry view="tasks" taskId={taskId} beforeJobId={beforeJobId} fingerprint={snapshotFingerprint(board)} />} />
      <WriteProgressPanel />
      <p className="text-base text-muted">Mỗi lượt AI đã chạy, mới nhất trước.</p>
      <CrewJobPage jobs={board.jobs} nextJobCursor={board.nextJobCursor} isLatest={beforeJobId === undefined} />
      <section aria-labelledby="video-states" className="glass rounded-2xl px-4 py-2">
        <div className="flex items-baseline justify-between gap-2 border-b border-white/10 py-2">
          <h2 id="video-states" className="text-xl font-bold">Trạng thái video</h2>
          <p className="text-sm text-muted">Tối đa {board.limit} video, ưu tiên việc đang mở</p>
        </div>
        {!board.tasks.length && <p className="py-3 text-sm text-muted">Chưa có video.</p>}
        <ul className="divide-y divide-white/10">
          {TASK_STATES.flatMap((state) => board.tasks.filter((task) => task.state === state)).map((task) => <TaskRow key={task.id} task={task} />)}
        </ul>
      </section>
    </div>
  );
}

/** Recent production tasks with drill-down to persisted attempts and progress dependencies. */
export default function TaskManagerPage({ searchParams }: PageProps<"/studio/tasks">) {
  return (
    <Suspense fallback={<PageHeader title="Lịch sử việc" backHref="/studio" />}>
      <TaskBoardContent searchParams={searchParams} />
    </Suspense>
  );
}
