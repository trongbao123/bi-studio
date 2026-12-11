import { StructureReferences } from "./structure-references";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { and, desc, eq, sql } from "drizzle-orm";
import { PageHeader } from "@/components/page-header";
import { db } from "@/db";
import { chapters, crewJobs, series, videos } from "@/db/schema";
import { channelName } from "@/lib/channel-filter";
import { STATUS_LABEL } from "@/lib/flow/model";
import { LIFE_GENRE } from "@/lib/story/life";
import { LIFE_DOCTOR_PASS_SCORE } from "@/lib/story/life-doctor";
import { reviewScoreTone, scriptReviewFromJob, selectReviews, type ChapterReview } from "@/lib/studio/script-review";

const path = "/studio/script-review";
const pageSize = 50;
const selectStyle = "mt-1 block w-full rounded-md border border-border bg-surface-1 px-3 py-2 text-sm text-foreground";

async function loadReviews() {
  const database = db();
  const videoForChapter = database.select({ id: videos.id, status: videos.status }).from(videos)
    .where(eq(videos.chapterId, chapters.id))
    .orderBy(desc(sql`${videos.id} = ${crewJobs.videoId}`), desc(videos.id)).limit(1).as("chapter_video");
  const rows = await database.select({
    jobId: crewJobs.id, output: crewJobs.output, finishedAt: crewJobs.finishedAt, model: crewJobs.model,
    chapterId: chapters.id, number: chapters.number, title: chapters.title, channel: series.channel,
    videoId: videoForChapter.id, status: videoForChapter.status,
  }).from(crewJobs)
    .leftJoin(videos, eq(videos.id, crewJobs.videoId))
    .innerJoin(chapters, sql`${chapters.id} = coalesce(${crewJobs.chapterId}, ${videos.chapterId})`)
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .leftJoinLateral(videoForChapter, sql`true`)
    .where(and(eq(series.genre, LIFE_GENRE), eq(crewJobs.role, "critic"), eq(crewJobs.status, "done"), sql`${crewJobs.output} ? 'breakdown'`));
  return rows.map(scriptReviewFromJob).filter(review => review !== null);
}

function ReviewCard({ review }: { review: ChapterReview }) {
  const groups = new Map<number | null, ChapterReview["issues"]>();
  for (const issue of review.issues) {
    const act = issue.act ?? null;
    groups.set(act, [...(groups.get(act) ?? []), issue]);
  }
  return <article className="glass min-w-0 space-y-4 rounded-xl border border-border p-4 sm:p-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted">{channelName(review.channel)} · Chương {review.number}</p>
        <h2 className="mt-1 break-words text-xl font-semibold"><Link className="hover:text-gold" href={`/chapters/${review.chapterId}`}>{review.title}</Link></h2>
        <p className="mt-2 text-sm text-gold">{review.videoId && review.status
          ? <Link href={`/videos/${review.videoId}`}>Video #{review.videoId} · {STATUS_LABEL[review.status]?.[0] ?? review.status}</Link>
          : "Chưa có video"}</p>
      </div>
      <div className="text-right"><span className="block text-xs text-muted">Tổng điểm</span>
        <strong className={`text-3xl tabular-nums ${reviewScoreTone(review.score)}`}>{review.score}</strong><span className="text-sm text-muted">/100</span>
        {review.disqualifiers.length > 0 && <strong className="block text-sm text-red-400">Loại ngay</strong>}
      </div>
    </header>
    <p className="break-words text-xs text-muted">{review.finishedAt?.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) ?? "Chưa rõ thời điểm chấm"} · {review.model ?? "Chưa ghi model"}</p>
    {review.scoreHistory.length > 0 && <p className="text-sm">Điểm từng lượt: {review.scoreHistory.join(" → ")} · Bản giữ lại: {review.score}/100</p>}
    <details className="border-t border-border pt-3 text-sm">
      <summary className="cursor-pointer font-medium text-gold">Bảng điểm và góp ý</summary>
      <div className="mt-4 space-y-5 break-words">
        <ul className="grid gap-4 sm:grid-cols-2">{review.axes.map(axis => <li key={axis.label}>
          <div className="flex justify-between gap-2"><strong>{axis.label}</strong><span>{axis.points}/{axis.max}</span></div>
          <progress aria-label={axis.label} className="my-1 h-2 w-full accent-gold" max={axis.max} value={axis.points} />
          <p className="text-muted">{axis.reason ?? "Lượt chấm chưa lưu lý do riêng."}</p>
        </li>)}</ul>
        <section><h3 className="font-semibold">Lỗi loại ngay</h3>
          {review.disqualifiers.length ? <ul className="list-disc pl-5 text-red-400">{review.disqualifiers.map((rule, i) => <li key={i}>{rule}</li>)}</ul> : <p className="text-muted">Không ghi nhận.</p>}
        </section>
        {review.reasons.length + review.conflicts.length > 0 && <section><h3 className="font-semibold">Nhận xét chung</h3>
          <ul className="list-disc space-y-1 pl-5">{[...review.reasons, ...review.conflicts.map(conflict => `Lệch hồ sơ: ${conflict}`)].map((reason, i) => <li key={i}>{reason}</li>)}</ul></section>}
        <section><h3 className="font-semibold">Góp ý theo đoạn</h3>
          {!groups.size && <p className="text-muted">Không có góp ý theo đoạn.</p>}
          {Array.from(groups, ([act, issues]) => <div className="mt-3 space-y-2" key={act ?? "none"}>
            {(act || groups.size > 1) && <h4 className="text-gold">{act ? `Hồi ${act}` : "Chưa xác định hồi"}</h4>}
            {issues.map((issue, i) => <div className="rounded-md bg-surface-1 p-3" key={i}>
              <strong>Đoạn {issue.para + 1}</strong>
              <blockquote className="my-2 border-l-2 border-border pl-3 text-muted">{issue.excerpt ?? "Lượt chấm chưa lưu trích đoạn."}</blockquote>
              <p>{issue.note}</p>
            </div>)}
          </div>)}
        </section>
      </div>
    </details>
  </article>;
}

async function ReviewList({ searchParams }: PageProps<"/studio/script-review">) {
  await connection();
  const params = await searchParams;
  const param = (key: string) => typeof params[key] === "string" ? params[key] : undefined;
  const filters = { channel: param("channel"), score: param("score"), sort: param("sort") };
  const reviews = await loadReviews();
  const channels = [...new Set(reviews.map(review => review.channel))].sort();
  const selected = selectReviews(reviews, filters);
  return <>
    <StructureReferences />
    <form action={path} className="grid items-end gap-3 rounded-xl border border-border p-4 sm:grid-cols-4">
      <label className="text-xs text-muted">Kênh<select name="channel" defaultValue={filters.channel} className={selectStyle}>
        <option value="">Tất cả kênh</option>{channels.map(channel => <option key={channel} value={channel}>{channelName(channel)}</option>)}</select></label>
      <label className="text-xs text-muted">Khoảng điểm<select name="score" defaultValue={filters.score} className={selectStyle}>
        <option value="">Tất cả điểm</option><option value="below">Dưới {LIFE_DOCTOR_PASS_SCORE}</option><option value="pass">Đạt (≥ {LIFE_DOCTOR_PASS_SCORE})</option></select></label>
      <label className="text-xs text-muted">Sắp xếp<select name="sort" defaultValue={filters.sort} className={selectStyle}>
        <option value="newest">Mới nhất</option><option value="lowest">Điểm thấp nhất</option></select></label>
      <button className="rounded-md border border-gold/50 px-3 py-2 text-sm font-semibold text-gold">Áp dụng</button>
    </form>
    {selected.length ? <div className="space-y-3"><p className="text-sm text-muted">{Math.min(pageSize, selected.length)} / {selected.length} chương</p>
      {selected.slice(0, pageSize).map(review => <ReviewCard key={review.chapterId} review={review} />)}</div>
      : <div className="glass space-y-2 rounded-xl p-6"><h2 className="font-semibold">{reviews.length ? "Không có chương khớp bộ lọc" : "Chưa có chương được chấm"}</h2>
        {reviews.length ? <Link className="text-gold" href={path}>Xóa bộ lọc</Link> : <p className="text-sm text-muted">Bảng điểm sẽ xuất hiện khi Script Doctor chấm xong kịch bản chuyện đời đầu tiên.</p>}</div>}
  </>;
}

export default function ScriptReviewPage(props: PageProps<"/studio/script-review">) {
  return <section className="space-y-5"><PageHeader compact title="Kiểm kịch bản" description="Điểm và góp ý từ lượt chấm Script Doctor gần nhất của mỗi chương chuyện đời." />
    <Suspense fallback={<p role="status">Đang tải bảng điểm…</p>}><ReviewList {...props} /></Suspense></section>;
}
