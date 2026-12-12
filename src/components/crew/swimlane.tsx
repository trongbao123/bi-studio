import { Chip, type ChipTone } from "@/components/flow/ui-local";
import { roleById } from "@/lib/crew/roster";
import { timelineBounds, timelineSpan, toLanes, type CrewTimelineJob } from "@/lib/crew/swimlane";

const STATUS_STYLE: Record<CrewTimelineJob["status"], string> = {
  queued: "bg-zinc-700 text-zinc-100",
  running: "bg-sky-900 text-sky-100",
  done: "bg-emerald-900 text-emerald-100",
  returned: "bg-amber-900 text-amber-100",
  failed: "bg-rose-900 text-rose-100",
  skipped: "bg-zinc-800 text-zinc-200",
};

const STATUS_TEXT: Record<CrewTimelineJob["status"], { label: string; tone: ChipTone }> = {
  queued: { label: "Chờ", tone: "idle" }, running: { label: "Đang làm", tone: "run" }, done: { label: "Xong", tone: "ok" },
  returned: { label: "Bị trả về", tone: "wait" }, failed: { label: "Lỗi", tone: "bad" }, skipped: { label: "Bỏ qua", tone: "idle" },
};

const TIME_FORMAT = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });

export function Swimlane({ jobs }: { jobs: CrewTimelineJob[] }) {
  const lanes = toLanes(jobs);
  if (lanes.length === 0) return <p className="glass rounded-2xl p-4 text-base text-muted">Chưa ghi nhận lượt làm việc nào cho video này. Khi video chạy qua đoàn phim, các lượt sẽ hiện ở đây.</p>;

  const bounds = timelineBounds(jobs, new Date());
  return (
    <dl className="glass divide-y divide-border rounded-2xl px-4">
      <div className="grid gap-2 pb-2 pt-3 text-sm text-muted sm:grid-cols-[12rem_1fr]">
        <dt>Vai</dt>
        <dd className="flex flex-wrap justify-between gap-2">
          <time>{TIME_FORMAT.format(bounds.start)}</time>
          <time>{TIME_FORMAT.format(bounds.end)}</time>
        </dd>
      </div>
      {lanes.map(({ role, jobs }) => (
        <div key={role} className="grid gap-2 py-3 sm:grid-cols-[12rem_1fr]">
          <dt className="text-lg font-bold">{roleById(role).title}</dt>
          <dd className="min-w-0">
            <ol className="space-y-1">
              {jobs.map((job) => {
                const span = timelineSpan(job, bounds);
                const label = `Lượt ${job.attempt}`;
                return (
                  <li key={job.id}>
                    {span && (
                      <div aria-hidden="true" className="relative h-3 rounded bg-zinc-800/60">
                        <div className={`absolute h-full min-w-1 rounded border border-current ${STATUS_STYLE[job.status]}`} style={{ left: `${span.left}%`, width: `${span.width}%` }} />
                      </div>
                    )}
                    <details className="text-base">
                      <summary className="flex min-h-11 cursor-pointer items-center gap-2"><span className="text-muted">{label}</span><Chip tone={STATUS_TEXT[job.status].tone}>{STATUS_TEXT[job.status].label}</Chip></summary>
                      {job.startedAt && <p>{TIME_FORMAT.format(job.startedAt)}{job.finishedAt && ` – ${TIME_FORMAT.format(job.finishedAt)}`}</p>}
                      {job.summary && <p className="break-words">{job.summary}</p>}
                    </details>
                  </li>
                );
              })}
            </ol>
          </dd>
        </div>
      ))}
    </dl>
  );
}
