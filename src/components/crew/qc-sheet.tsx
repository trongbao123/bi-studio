import type { VideoQc } from "@/db/schema";

export function QcSheet({ qc, videoUrl }: { qc: VideoQc; videoUrl?: string }) {
  return (
    <div className="space-y-2 text-sm">
      <p>{qc.score ?? "Chưa chấm được"} · {qc.decision} · {qc.rounds} vòng sửa{qc.engine && ` · QC ${qc.engine === "cpu" ? "CPU" : "Kaggle"}`}</p>
      <ul className="space-y-1">
        {qc.issues.map((issue, index) => (
          <li key={index}>
            {videoUrl && <a className="mr-2 text-gold underline" href={`${videoUrl}#t=${issue.at}`}>{Math.floor(issue.at)}s</a>}
            {issue.criterion} · {issue.note}
          </li>
        ))}
      </ul>
    </div>
  );
}
