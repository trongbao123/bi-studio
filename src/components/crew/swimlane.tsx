import { roleById } from "@/lib/crew/roster";
import { toLanes, type CrewTimelineJob } from "@/lib/crew/swimlane";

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

  return (
    <dl className="divide-y divide-border">
      {lanes.map(({ role, jobs }) => (
        <div key={role} className="grid gap-2 py-3 sm:grid-cols-[12rem_1fr]">
          <dt className="text-sm font-medium">{roleById(role).title}</dt>
          <dd className="flex min-w-0 flex-wrap gap-2">
            {jobs.map((job) => (
              <div key={job.id} className={`max-w-full rounded-lg px-3 py-2 text-xs ${STATUS_STYLE[job.status]}`}>
                <p>Lượt {job.attempt} · {job.status}</p>
                {job.startedAt && <p>{TIME_FORMAT.format(job.startedAt)}{job.finishedAt && ` – ${TIME_FORMAT.format(job.finishedAt)}`}</p>}
                {job.summary && <p className="break-words">{job.summary}</p>}
              </div>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}
