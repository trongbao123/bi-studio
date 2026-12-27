import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { WriteProgressPanel } from "@/components/write-progress-panel";
import { Chip } from "@/components/ui/chip";
import { PageHeader } from "@/components/ui/page-header";
import { doctorVerdict } from "@/lib/chapter-doctor";
import { ensurePromptPack } from "@/lib/prompts/store";
import { channelName } from "@/lib/channel-filter";
import { LIFE_DOCTOR_PASS_SCORE } from "@/lib/story/life-doctor";
import { reviewScoreTone, type ChapterReview } from "@/lib/studio/script-review";
import { chapterExists, loadChapterReviews } from "@/lib/studio/script-review-query";
import { DisqualifierChip, ReviewTime } from "../review-meta";

const panel = "glass min-w-0 space-y-4 rounded-2xl p-4 sm:p-5";

function AxisScores({ axes }: Pick<ChapterReview, "axes">) {
  return <section className={panel}>
    <h2 className="text-xl font-bold">Điểm từng trục</h2>
    {axes.some(axis => !axis.reason) && <p className="text-sm text-muted">Lượt chấm thiếu lý do riêng cho một số trục.</p>}
    <ul className="grid gap-x-8 gap-y-5 sm:grid-cols-2">{axes.map(axis => <li key={axis.label} className="space-y-2">
      <div className="flex justify-between gap-3 text-base"><span><strong>{axis.label}</strong>{axis.turnCount !== undefined && <small className="ml-2 text-sm text-muted">{axis.turnCount} nhịp đổi tình thế</small>}</span><span className={reviewScoreTone(axis)}>{axis.points}/{axis.max}</span></div>
      <div role="meter" aria-label={axis.label} aria-valuemin={0} aria-valuemax={axis.max} aria-valuenow={axis.points}
        className={`h-2 overflow-hidden rounded-full bg-surface-1 ${reviewScoreTone(axis)}`}>
        <div className="h-full rounded-full bg-current" style={{ width: `${100 * axis.points / axis.max}%` }} />
      </div>
      {axis.reason && <p className="text-base leading-relaxed text-muted">{axis.reason}</p>}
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
  return <section className={panel}><h2 className="text-xl font-bold">Góp ý theo đoạn</h2>
    {!groups.size && <p className="text-base text-muted">Không có góp ý theo đoạn.</p>}
    {Array.from(groups, ([act, notes]) => <div key={act ?? "none"} className="space-y-3">
      {(act !== null || groups.size > 1) && <h3 className="text-base font-semibold text-gold">{act ? `Hồi ${act}` : "Chưa xác định hồi"}</h3>}
      {notes.map((issue, i) => <article key={i} className="space-y-2 rounded-xl bg-surface-1 p-4 text-base">
        <h4 className="font-medium">Đoạn {issue.para + 1}</h4>
        {issue.excerpt && <blockquote className="border-l-2 border-border pl-3 text-muted">{issue.excerpt}</blockquote>}
        <p className="leading-relaxed">{issue.note}</p>
      </article>)}
    </div>)}
  </section>;
}

async function ReviewDetail({ params }: PageProps<"/studio/script-review/[chapterId]">) {
  await connection();
  await ensurePromptPack();
  const { chapterId } = await params;
  const id = Number(chapterId);
  if (!/^\d+$/.test(chapterId) || !Number.isSafeInteger(id) || id < 1 || id > 2147483647) notFound();
  const history = await loadChapterReviews(id);
  const review = history[0];
  if (!review) {
    if (!(await chapterExists(id))) notFound();

    return <div className="page-wrap-reading space-y-4">
      <PageHeader title="Kiểm kịch bản" backHref="/studio/script-review" />
      <section className={panel}>
        <h2 className="text-xl font-bold">Chương này chưa có lượt chấm</h2>
        <p className="text-base text-muted">Điểm và góp ý sẽ hiện ở đây sau khi Script Doctor chấm.</p>
        <Link href={`/chapters/${id}`} className="inline-flex min-h-12 items-center text-base text-gold">Mở chương</Link>
      </section>
    </div>;
  }
  const comments = [...review.reasons, ...review.conflicts.map(conflict => `Lệch hồ sơ: ${conflict}`)];
  const verdict = doctorVerdict(review.score);

  return <div className="page-wrap-reading space-y-4 break-words">
    <PageHeader title={`Chương ${review.number}: ${review.title}`} backHref="/studio/script-review" />
    <header className={panel}>
      <p className="text-base text-muted">{channelName(review.channel)}</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p><strong className={`text-5xl tabular-nums ${reviewScoreTone(review.score)}`}>{Math.round(review.score)}</strong><span className="text-lg text-muted">/100</span></p>
        <div className="space-y-1">
          <Chip tone={verdict.tone}>{verdict.label}</Chip>
          <p className="text-sm text-muted">Đạt từ {LIFE_DOCTOR_PASS_SCORE} điểm</p>
        </div>
      </div>
      <p className="text-sm text-muted">{review.model ?? "Chưa ghi model"} · <ReviewTime date={review.finishedAt} /></p>
      <div className="flex flex-wrap gap-x-5 text-base text-gold">
        <Link href={`/chapters/${review.chapterId}`} className="inline-flex min-h-12 items-center">Mở chương</Link>
        {review.videoId && <Link href={`/videos/${review.videoId}`} className="inline-flex min-h-12 items-center">Video #{review.videoId}</Link>}
      </div>
      {review.disqualifiers.length > 0 && <div className="flex flex-wrap gap-2">{review.disqualifiers.map((label, i) =>
        <DisqualifierChip key={i} label={`Loại ngay · ${label}`} />)}</div>}
    </header>
    <WriteProgressPanel chapterId={review.chapterId} />
    <AxisScores axes={review.axes} />
    {comments.length > 0 && <section className={panel}><h2 className="text-xl font-bold">Nhận xét chung</h2>
      <ul className="list-disc space-y-2 pl-5 text-base">{comments.map((comment, i) => <li key={i}>{comment}</li>)}</ul></section>}
    <IssueNotes issues={review.issues} />
    <section className={panel}><h2 className="text-xl font-bold">Lịch sử chấm</h2>
      <ol className="divide-y divide-border">{history.map(item => <li key={item.jobId} className="flex flex-wrap items-center justify-between gap-2 py-3">
        <span className="text-base text-muted"><ReviewTime date={item.finishedAt} /></span>
        <strong className={reviewScoreTone(item.score)}>{item.scoreHistory.length > 0 && "Bản giữ lại · "}{item.score}/100</strong>
        {item.scoreHistory.length > 0 && <p className="w-full text-base text-muted">Điểm từng lượt: {item.scoreHistory.join(" → ")}</p>}
      </li>)}</ol>
    </section>
  </div>;
}

export default function ChapterReviewPage(props: PageProps<"/studio/script-review/[chapterId]">) {
  return <Suspense fallback={<p role="status" className="text-base text-muted">Đang tải lượt chấm…</p>}><ReviewDetail {...props} /></Suspense>;
}
