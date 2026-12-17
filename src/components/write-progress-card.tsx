import Link from "next/link";
import { BADGE_BASE, TONE_DONE, TONE_ERROR, TONE_RUN, TONE_WAIT } from "@/lib/studio/ops-status-tone";
import { WRITE_PROGRESS_STALE_MS, WRITE_PROGRESS_STEP_LABELS } from "@/lib/story/constants/write-progress.constant";
import { WriteProgressStatus } from "@/lib/story/enums/WriteProgressStatus.enum";
import { WriteProgressStep } from "@/lib/story/enums/WriteProgressStep.enum";
import type { WriteProgressView } from "@/lib/story/write-progress-query";

/** Đầu vào thẻ tiến độ. */
interface WriteProgressCardProps {
  /** Tiến độ cần hiện. */
  progress: WriteProgressView;
  /** Giờ hiện tại, mili giây, để tính thời gian chạy và phát hiện lượt đã dừng. */
  now: number;
  /** Hiện tiêu đề chương (dùng trong danh sách). */
  showTitle?: boolean;
}

/** Số giây mỗi phút. */
const SECONDS_PER_MINUTE = 60;

/** Số mili giây mỗi giây. */
const MS_PER_SECOND = 1000;

/** Mốc phần trăm đầy thanh tiến độ. */
const FULL_PERCENT = 100;

/** Thời gian đã chạy dạng "3 phút 05 giây". */
export function formatElapsed(startedAt: string, now: number): string {
  const elapsedMs = now - Date.parse(startedAt);
  const total = Math.max(0, Math.floor(elapsedMs / MS_PER_SECOND));
  const minutes = Math.floor(total / SECONDS_PER_MINUTE);
  const seconds = String(total % SECONDS_PER_MINUTE).padStart(2, "0");

  return minutes > 0 ? `${minutes} phút ${seconds} giây` : `${total} giây`;
}

/** Nhãn và màu của trạng thái; lượt "đang chạy" lâu không cập nhật hiện là có thể đã dừng. */
function statusBadge(progress: WriteProgressView, now: number): { label: string; tone: string } {
  if (progress.status === WriteProgressStatus.Done) {
    return { label: "Đã viết xong", tone: TONE_DONE };
  }
  if (progress.status === WriteProgressStatus.Failed) {
    return { label: "Viết lỗi", tone: TONE_ERROR };
  }

  const stale = now - Date.parse(progress.updatedAt) > WRITE_PROGRESS_STALE_MS;

  return stale ? { label: "Có thể đã dừng", tone: TONE_WAIT } : { label: "Đang viết", tone: TONE_RUN };
}

/** Thẻ "Đang viết": bước, tiến độ Writer, điểm Doctor từng vòng, số từ, thời gian chạy, đoạn xem trước và link run. */
export function WriteProgressCard({ progress, now, showTitle = false }: WriteProgressCardProps) {
  const badge = statusBadge(progress, now);
  const running = progress.status === WriteProgressStatus.Running;
  const stepLabel = WRITE_PROGRESS_STEP_LABELS[progress.step];
  const hasParts = progress.step === WriteProgressStep.Writer && progress.partIndex !== null && progress.partTotal !== null;
  const partRatio = (progress.partIndex ?? 0) / (progress.partTotal ?? 1);
  const percent = hasParts ? Math.min(FULL_PERCENT, Math.round(FULL_PERCENT * partRatio)) : 0;
  const clockEnd = running ? now : Date.parse(progress.updatedAt);
  const elapsed = formatElapsed(progress.startedAt, clockEnd);
  const doctorLine = progress.doctorScores.map((score, i) => `vòng ${i + 1}: ${Math.round(score)}`).join(" · ");
  const runLabel = running ? "đã chạy" : "chạy";
  const title = progress.title || `Chương #${progress.chapterId}`;

  return (
    <article className="glass min-w-0 space-y-3 break-words rounded-2xl p-4" aria-label={`Tiến độ viết chương ${progress.chapterId}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={`${BADGE_BASE} ${badge.tone}`}>{badge.label}</span>
        {showTitle && <Link href={`/chapters/${progress.chapterId}`} className="min-w-0 flex-1 basis-40 truncate font-medium hover:underline">{title}</Link>}
        <span className="text-sm text-muted">{progress.command ?? "Studio"}</span>
      </div>
      <p className="text-base"><strong>{stepLabel}</strong>{hasParts && <span className="ml-2 text-muted">phần {progress.partIndex}/{progress.partTotal}</span>}</p>
      {hasParts && <div role="progressbar" aria-label="Tiến độ Writer" aria-valuemin={0} aria-valuemax={FULL_PERCENT} aria-valuenow={percent} className="h-2 overflow-hidden rounded-full bg-surface-1">
        <div className="h-full rounded-full bg-cyan-400" style={{ width: `${percent}%` }} />
      </div>}
      {progress.detail && running && <p className="text-sm text-muted">{progress.detail}</p>}
      {progress.doctorScores.length > 0 && <p className="text-base">Điểm Doctor: {doctorLine}</p>}
      <p className="text-sm text-muted">{progress.words.toLocaleString("vi-VN")} từ · {runLabel} {elapsed}</p>
      {progress.reason && <p className="text-sm text-red-300/90">{progress.reason}</p>}
      {progress.preview && <blockquote className="max-h-40 overflow-y-auto border-l-2 border-border pl-3 text-sm leading-relaxed text-muted">…{progress.preview}</blockquote>}
      {progress.runUrl && <a href={progress.runUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm font-medium text-gold hover:underline">Xem run trên GitHub</a>}
    </article>
  );
}
