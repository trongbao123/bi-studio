import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Bone } from "@/components/skeletons";
import { Chip } from "@/components/ui/chip";
import { EmptyNote } from "@/components/ui/empty-note";
import { PageHeader } from "@/components/ui/page-header";
import { doctorVerdict } from "@/lib/chapter-doctor";
import { ensurePromptPack } from "@/lib/prompts/store";
import { channelName } from "@/lib/channel-filter";
import { LIFE_DOCTOR_PASS_SCORE } from "@/lib/story/life-doctor";
import { reviewScoreTone } from "@/lib/studio/script-review";
import { loadReviewPage, reviewChannels } from "@/lib/studio/script-review-query";
import { ReviewFilters } from "./review-filters";
import { DisqualifierChip, ReviewTime } from "./review-meta";
import { StructureReferences } from "./structure-references";

const path = "/studio/script-review";

async function ReviewList({ searchParams }: PageProps<"/studio/script-review">) {
  await connection();
  await ensurePromptPack();
  const params = await searchParams;
  const param = (key: string) => typeof params[key] === "string" ? params[key] : undefined;
  const filters = { channel: param("channel"), score: param("score"), sort: param("sort") };
  const requestedPage = Number(param("page"));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const [{ reviews, hasNext }, channels] = await Promise.all([loadReviewPage(filters, page), reviewChannels()]);
  function pageHref(number: number) {
    const query = new URLSearchParams({ page: String(number) });
    for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
    return `${path}?${query}`;
  }

  return <>
    <ReviewFilters fields={[
      { name: "channel", label: "Kênh", options: [{ value: "", label: "Tất cả kênh" }, ...channels.map(({ channel }) => ({ value: channel, label: channelName(channel) }))] },
      { name: "score", label: "Khoảng điểm", options: [{ value: "", label: "Tất cả điểm" }, { value: "below", label: `Dưới ${LIFE_DOCTOR_PASS_SCORE}` }, { value: "pass", label: `Đạt (từ ${LIFE_DOCTOR_PASS_SCORE})` }] },
      { name: "sort", label: "Sắp xếp", options: [{ value: "newest", label: "Mới nhất" }, { value: "lowest", label: "Điểm thấp nhất" }] },
    ]} />
    <ul className="space-y-3">{reviews.map(review => {
      const verdict = doctorVerdict(review.score);
      return <li key={review.chapterId}><Link href={`${path}/${review.chapterId}`} className="glass grid min-h-20 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl p-4 active:bg-surface-3">
        <div className="min-w-0 space-y-1.5">
          <p className="text-sm text-muted">{channelName(review.channel)} · Chương {review.number}</p>
          <h2 className="line-clamp-2 break-words text-base font-semibold leading-snug">{review.title}</h2>
          <p className="text-sm text-muted"><ReviewTime date={review.finishedAt ? new Date(review.finishedAt + "Z") : null} /></p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <span><strong className={`text-3xl tabular-nums ${reviewScoreTone(review.score)}`}>{Math.round(review.score)}</strong><span className="text-sm text-muted">/100</span></span>
          <Chip tone={verdict.tone}>{verdict.label}</Chip>
          {review.disqualified && <DisqualifierChip label="Loại ngay" />}
        </div>
      </Link></li>;
    })}</ul>
    {!reviews.length && <EmptyNote title={channels.length ? "Không có chương ở trang này" : "Chưa có chương nào được chấm"} hint={channels.length ? undefined : "Điểm hiện sau khi Script Doctor chấm chương chuyện đời đầu tiên."}>
      {channels.length > 0 && <Link className="inline-flex min-h-12 items-center text-base text-gold" href={path}>Xem tất cả chương</Link>}
    </EmptyNote>}
    {(page > 1 || hasNext) && <nav aria-label="Phân trang" className="flex flex-wrap items-center justify-center gap-3 text-base">
      {page > 1 && <Link href={pageHref(page - 1)} className="btn-secondary inline-flex min-h-12 items-center !text-base">Trang trước</Link>}
      <span className="text-muted">Trang {page}</span>
      {hasNext && <Link href={pageHref(page + 1)} className="btn-secondary inline-flex min-h-12 items-center !text-base">Trang sau</Link>}
    </nav>}
  </>;
}

/** Bảng điểm Script Doctor: chương nào cần xem nằm ngay trên đầu, mỗi chương một thẻ có điểm + chip đạt/chưa. */
export default function ScriptReviewPage(props: PageProps<"/studio/script-review">) {
  return <div className="page-wrap space-y-4">
    <PageHeader title="Kiểm kịch bản" backHref="/studio" action={<Link href="/studio/room/development" className="inline-flex min-h-12 items-center text-base text-gold">Phòng phát triển</Link>} />
    <p className="text-base text-muted">Điểm Script Doctor gần nhất của mỗi chương chuyện đời. Từ {LIFE_DOCTOR_PASS_SCORE} điểm là đạt.</p>
    <Suspense fallback={<Bone className="h-64 w-full rounded-2xl" />}>
      <StructureReferences />
      <ReviewList {...props} />
    </Suspense>
  </div>;
}
