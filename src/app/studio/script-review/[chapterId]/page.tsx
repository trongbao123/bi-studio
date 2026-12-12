import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { channelName } from "@/lib/channel-filter";
import { reviewScoreTone, type ChapterReview } from "@/lib/studio/script-review";
import { loadChapterReviews } from "@/lib/studio/script-review-query";
import { DisqualifierChip, ReviewTime } from "../review-meta";

const panel = "glass min-w-0 space-y-4 rounded-xl border border-border p-5 sm:p-6";

function AxisScores({ axes }: Pick<ChapterReview, "axes">) {
  return <section className={panel}>
    <h2 className="text-xl font-semibold">Điểm từng trục</h2>
    {axes.some(axis => !axis.reason) && <p className="text-xs text-muted">Lượt chấm thiếu lý do riêng cho một số trục.</p>}
    <ul className="grid gap-x-8 gap-y-5 sm:grid-cols-2">{axes.map(axis => <li key={axis.label} className="space-y-2">
      <div className="flex justify-between gap-3"><span><strong>{axis.label}</strong>{axis.turnCount !== undefined && <small className="ml-2 text-muted">{axis.turnCount} nhịp đổi tình thế</small>}</span><span className={reviewScoreTone(axis)}>{axis.points}/{axis.max}</span></div>
      <div role="meter" aria-label={axis.label} aria-valuemin={0} aria-valuemax={axis.max} aria-valuenow={axis.points}
        className={`h-2 overflow-hidden rounded-full bg-surface-1 ${reviewScoreTone(axis)}`}>
        <div className="h-full rounded-full bg-current" style={{ width: `${100 * axis.points / axis.max}%` }} />
      </div>
      {axis.reason && <p className="text-sm leading-relaxed text-muted">{axis.reason}</p>}
    </li>)}</ul>
  </section>;
}

function IssueNotes({ issues }: Pick<ChapterReview, "issues">) {
  const groups = new Map<number | null, ChapterReview["issues"]>();
  for (const issue of issues) {
    const act = issue.act ?? null;
    const group = groups.get(act);
    if (group) group.push(issue);
    else groups.set(act, [issue]);
  }
  return <section className={panel}><h2 className="text-xl font-semibold">Góp ý theo đoạn</h2>
    {!groups.size && <p className="text-sm text-muted">Không có góp ý theo đoạn.</p>}
    {Array.from(groups, ([act, notes]) => <div key={act ?? "none"} className="space-y-3">
      {(act !== null || groups.size > 1) && <h3 className="font-medium text-gold">{act ? `Hồi ${act}` : "Chưa xác định hồi"}</h3>}
      {notes.map((issue, i) => <article key={i} className="space-y-2 rounded-lg bg-surface-1 p-4">
        <h4 className="font-medium">Đoạn {issue.para + 1}</h4>
        {issue.excerpt && <blockquote className="border-l-2 border-border pl-3 text-sm text-muted">{issue.excerpt}</blockquote>}
        <p className="leading-relaxed">{issue.note}</p>
      </article>)}
    </div>)}
  </section>;
}

async function ReviewDetail({ params }: PageProps<"/studio/script-review/[chapterId]">) {
  await connection();
  const { chapterId } = await params;
  const id = Number(chapterId);
  if (!/^\d+$/.test(chapterId) || !Number.isSafeInteger(id) || id < 1 || id > 2147483647) notFound();
  const history = await loadChapterReviews(id);
  const review = history[0];
  if (!review) notFound();
  const comments = [...review.reasons, ...review.conflicts.map(conflict => `Lệch hồ sơ: ${conflict}`)];
  return <div className="space-y-5 break-words">
    <Link href="/studio/script-review" className="text-sm text-gold">← Kiểm kịch bản</Link>
    <header className={panel}>
      <p className="text-sm text-muted">{channelName(review.channel)} · Chương {review.number}</p>
      <div className="grid items-start gap-4 sm:grid-cols-[1fr_auto]">
        <h1 className="text-3xl font-semibold">{review.title}</h1>
        <div><span className="block text-xs text-muted">Tổng điểm</span>
          <strong className={`text-5xl tabular-nums ${reviewScoreTone(review.score)}`}>{review.score}</strong><span className="text-muted">/100</span></div>
      </div>
      <p className="text-sm text-muted">{review.model ?? "Chưa ghi model"} · <ReviewTime date={review.finishedAt} /></p>
      <div className="flex flex-wrap gap-4 text-sm text-gold">
        <Link href={`/chapters/${review.chapterId}`}>Mở chương →</Link>
        {review.videoId && <Link href={`/videos/${review.videoId}`}>Video #{review.videoId} →</Link>}
      </div>
      {review.disqualifiers.length > 0 && <div className="flex flex-wrap gap-2">{review.disqualifiers.map((label, i) =>
        <DisqualifierChip key={i} label={`Loại ngay · ${label}`} />)}</div>}
    </header>
    <AxisScores axes={review.axes} />
    {comments.length > 0 && <section className={panel}><h2 className="text-xl font-semibold">Nhận xét chung</h2>
      <ul className="list-disc space-y-2 pl-5">{comments.map((comment, i) => <li key={i}>{comment}</li>)}</ul></section>}
    <IssueNotes issues={review.issues} />
    <section className={panel}><h2 className="text-xl font-semibold">Lịch sử chấm</h2>
      <ol className="divide-y divide-border">{history.map(item => <li key={item.jobId} className="flex flex-wrap items-center justify-between gap-2 py-3">
        <span className="text-sm text-muted"><ReviewTime date={item.finishedAt} /></span>
        <strong className={reviewScoreTone(item.score)}>{item.scoreHistory.length > 0 && "Bản giữ lại · "}{item.score}/100</strong>
        {item.scoreHistory.length > 0 && <p className="w-full text-sm text-muted">Điểm từng lượt: {item.scoreHistory.join(" → ")}</p>}
      </li>)}</ol>
    </section>
  </div>;
}

export default function ChapterReviewPage(props: PageProps<"/studio/script-review/[chapterId]">) {
  return <Suspense fallback={<p role="status">Đang tải lượt chấm…</p>}><ReviewDetail {...props} /></Suspense>;
}
