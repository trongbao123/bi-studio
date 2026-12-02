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

const TIME_FORMAT = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });

export function Swimlane({ jobs }: { jobs: CrewTimelineJob[] }) {
  const lanes = toLanes(jobs);
  if (lanes.length === 0) return <p className="text-sm text-muted">Chưa ghi nhận lượt làm việc.</p>;

  const bounds = timelineBounds(jobs, new Date());
  return (
    <dl className="divide-y divide-border">
      <div className="grid gap-2 pb-2 text-xs text-muted sm:grid-cols-[12rem_1fr]">
        <dt>Vai</dt>
        <dd className="flex flex-wrap justify-between gap-2">
          <time>{TIME_FORMAT.format(bounds.start)}</time>
          <time>{TIME_FORMAT.format(bounds.end)}</time>
        </dd>
      </div>
      {lanes.map(({ role, jobs }) => (
        <div key={role} className="grid gap-2 py-3 sm:grid-cols-[12rem_1fr]">
          <dt className="text-sm font-medium">{roleById(role).title}</dt>
          <dd className="min-w-0">
            <ol className="space-y-1">
              {jobs.map((job) => {
                const span = timelineSpan(job, bounds);
                const label = `Lượt ${job.attempt} · ${job.status}`;
                return (
                  <li key={job.id}>
                    {span && (
                      <div aria-hidden="true" className="relative h-3 rounded bg-zinc-800/60">
                        <div className={`absolute h-full min-w-1 rounded border border-current ${STATUS_STYLE[job.status]}`} style={{ left: `${span.left}%`, width: `${span.width}%` }} />
                      </div>
                    )}
                    <details className="text-xs">
                      <summary className="text-muted">{label}</summary>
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
