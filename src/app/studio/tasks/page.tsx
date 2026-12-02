import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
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

function TaskDetails({ detail }: { detail: NonNullable<TaskBoard["detail"]> }) {
  const { task, attempts, dependencies } = detail;
  return (
    <section id="task-detail" className="glass space-y-4 rounded-xl p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><p className="text-xs text-muted">#{task.id} · {TASK_STATE_LABELS[task.state]}</p>
          <h2 className="mt-1 text-xl font-semibold">{task.title}</h2></div>
        <div className="flex gap-3 text-sm">
          <Link href={`/videos/${task.id}`} className="text-gold underline">Quy trình video</Link>
          <Link href="/studio/tasks" className="text-muted underline">Đóng chi tiết</Link>
        </div>
      </div>
      {task.error && <p className="break-words text-sm text-danger">Pipeline · {task.error}</p>}
      {task.uploadError && <p className="break-words text-sm text-danger">Đăng YouTube · {task.uploadError}</p>}
      <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
        <div>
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
          <h3 className="text-sm font-semibold">Lượt thực hiện</h3>
          <p className="mt-1 text-xs text-muted">Tối đa {detail.attemptLimit} lượt gần nhất đang lưu.</p>
          {!attempts.length && <p className="mt-2 text-sm text-muted">Chưa ghi nhận lượt thực hiện.</p>}
          <ol className="mt-1 divide-y divide-border">
            {attempts.map((attempt) => (
              <li key={attempt.id} className="space-y-1 py-2 text-sm">
                <p>{isCrewRoleId(attempt.role) ? roleById(attempt.role).title : attempt.role} · Lượt {attempt.attempt} · {ATTEMPT_STATE_LABELS[attempt.status] ?? attempt.status}</p>
                <p className="text-xs text-muted">{attempt.model ?? "Chưa ghi model"}{attempt.startedAt && <> · <time dateTime={attempt.startedAt.toISOString()}>{formatTime(attempt.startedAt.toISOString())}</time></>}</p>
                {attempt.summary && <p className="break-words text-xs text-muted">{attempt.summary}</p>}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

async function TaskBoardContent({ searchParams }: Pick<PageProps<"/studio/tasks">, "searchParams">) {
  await connection();
  const { task } = await searchParams;
  const taskId = parseStudioTaskId(task);
  const board = await loadTaskBoard(taskId);
  return (
    <div className="space-y-5">
      <PageHeader title="Task Manager" description={`Tối đa ${board.limit} video, ưu tiên việc đang mở.`}
        actions={<StudioTelemetry view="tasks" taskId={taskId} fingerprint={snapshotFingerprint(board)} />} />
      {board.detail && <TaskDetails detail={board.detail} />}
      {taskId !== undefined && !board.detail && <p className="rounded-xl border border-border p-4 text-sm text-muted">Không tìm thấy task #{taskId}.</p>}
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
