import Link from "next/link";
import { channelName } from "@/lib/channel-filter";
import { describeJob } from "@/lib/studio/monitor/describe-job";
import { MonitorStage } from "@/lib/studio/monitor/enums/MonitorStage.enum";
import { MonitorState } from "@/lib/studio/monitor/enums/MonitorState.enum";
import { ScheduleState } from "@/lib/studio/monitor/enums/ScheduleState.enum";
import type { MonitorJob } from "@/lib/studio/monitor/monitor.types";

const STAGES: readonly { stage: MonitorStage; label: string }[] = [
  { stage: MonitorStage.Title, label: "Tiêu đề" },
  { stage: MonitorStage.Voice, label: "Giọng đọc" },
  { stage: MonitorStage.Art, label: "Vẽ ảnh" },
  { stage: MonitorStage.Video, label: "Dựng video" },
  { stage: MonitorStage.Publish, label: "Đăng" },
];

const FULL_PERCENT = 100;

const STOPPED_STATES: readonly MonitorState[] = [MonitorState.NeedsOwner, MonitorState.Slow];

const LATE_STATES: readonly ScheduleState[] = [ScheduleState.Late, ScheduleState.Tight];

function frameState({ stage, job }: { stage: MonitorStage; job: MonitorJob }): string {
  const { stage: current, state } = job.classification;
  if (stage !== current) {
    return stage < current ? "done" : "next";
  }

  return STOPPED_STATES.includes(state) ? "slow" : "now";
}

/**
 * Một video: tên, dải 5 chặng, còn bao lâu, hẹn đăng.
 * @param props - video và bây giờ
 * @returns một dòng
 */
export function JobRow({ job, now }: Readonly<{ job: MonitorJob; now: Date }>) {
  const { note, left, when, percent } = describeJob({ job, now });
  const { classification, schedule } = job;
  const stageLabel = STAGES.find((entry) => entry.stage === classification.stage)?.label;
  const isStopped = STOPPED_STATES.includes(classification.state);
  const fill = { "--p": `${percent ?? FULL_PERCENT}%` } as React.CSSProperties;

  return (
    <li className="mon-job">
      <div className="mon-name">
        <Link href={`/videos/${job.id}`}>{job.title}</Link>
        <span>Ch.{job.chapterNumber} · {channelName(job.channel)}</span>
      </div>
      <div className="mon-strip">
        <div className="mon-frames" role="img" aria-label={`Đang ở chặng ${stageLabel}`}>
          {STAGES.map(({ stage, label }) => <div key={stage} className="mon-frame" data-state={frameState({ stage, job })} style={fill}><span>{label}</span></div>)}
        </div>
        <p data-tone={isStopped ? "you" : undefined}>{note}</p>
      </div>
      <div className="mon-left"><b data-tone={isStopped ? "you" : undefined}>{left.main}</b><small>{left.sub}</small></div>
      <div className="mon-when"><b>{when.main}</b><small data-tone={LATE_STATES.includes(schedule.state) ? "bad" : undefined}>{when.sub}</small></div>
    </li>
  );
}
