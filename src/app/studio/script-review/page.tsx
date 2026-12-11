import { StructureReferences } from "./structure-references";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { channelName } from "@/lib/channel-filter";
import { LIFE_DOCTOR_PASS_SCORE } from "@/lib/story/life-doctor";
import { reviewScoreTone } from "@/lib/studio/script-review";
import { loadReviewPage, reviewChannels } from "@/lib/studio/script-review-query";
import { ReviewFilters } from "./review-filters";
import { DisqualifierChip, ReviewTime } from "./review-meta";

const path = "/studio/script-review";

async function ReviewList({ searchParams }: PageProps<"/studio/script-review">) {
  await connection();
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
    <StructureReferences />
    <ReviewFilters fields={[
      { name: "channel", label: "Kênh", options: [{ value: "", label: "Tất cả kênh" }, ...channels.map(({ channel }) => ({ value: channel, label: channelName(channel) }))] },
      { name: "score", label: "Khoảng điểm", options: [{ value: "", label: "Tất cả điểm" }, { value: "below", label: `Dưới ${LIFE_DOCTOR_PASS_SCORE}` }, { value: "pass", label: `Đạt (≥ ${LIFE_DOCTOR_PASS_SCORE})` }] },
      { name: "sort", label: "Sắp xếp", options: [{ value: "newest", label: "Mới nhất" }, { value: "lowest", label: "Điểm thấp nhất" }] },
    ]} />
    <div className="space-y-3">{reviews.map(review => <Link key={review.chapterId} href={`${path}/${review.chapterId}`}
      className="glass grid gap-3 rounded-xl border border-border p-5 hover:border-gold/50 sm:grid-cols-[1fr_auto]">
      <div className="min-w-0 space-y-2">
        <p className="text-xs text-muted">{channelName(review.channel)} · Chương {review.number}</p>
        <h2 className="break-words text-lg font-semibold">{review.title}</h2>
        <p className="text-xs text-muted"><ReviewTime date={review.finishedAt ? new Date(review.finishedAt + "Z") : null} /> · {review.model ?? "Chưa ghi model"}</p>
      </div>
      <div className="flex items-center gap-3">
        {review.disqualified && <DisqualifierChip label="Loại ngay" />}
        <span><strong className={`text-3xl tabular-nums ${reviewScoreTone(review.score)}`}>{review.score}</strong><span className="text-xs text-muted">/100</span></span>
      </div>
    </Link>)}</div>
    {!reviews.length && <div className="glass space-y-2 rounded-xl p-6">
      <p>{channels.length ? "Không có chương ở trang này." : "Chưa có chương được chấm."}</p>
      {channels.length > 0 && <Link className="text-sm text-gold" href={path}>Xem tất cả chương</Link>}
    </div>}
    {(page > 1 || hasNext) && <nav aria-label="Phân trang" className="flex flex-wrap items-center justify-center gap-5 text-sm">
      {page > 1 && <Link href={pageHref(page - 1)} className="text-gold">← Trang trước</Link>}
      <span className="text-muted">Trang {page}</span>
      {hasNext && <Link href={pageHref(page + 1)} className="text-gold">Trang sau →</Link>}
    </nav>}
  </>;
}

export default function ScriptReviewPage(props: PageProps<"/studio/script-review">) {
  return <section className="space-y-5"><PageHeader compact title="Kiểm kịch bản"
    description="Điểm và góp ý từ lượt chấm Script Doctor gần nhất của mỗi chương chuyện đời."
    actions={<Link href="/studio/room/development" className="text-sm text-gold">Phòng phát triển →</Link>} />
    <Suspense fallback={<p role="status">Đang tải bảng điểm…</p>}><ReviewList {...props} /></Suspense></section>;
}
