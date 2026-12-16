import { SeriesPauseControl } from "@/components/series-pause-control";
import { asc, eq } from "drizzle-orm";
import { BookOpen, Radio } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { planChaptersAction, updateSeriesAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Bone } from "@/components/skeletons";
import { Chip } from "@/components/ui/chip";
import { EmptyNote } from "@/components/ui/empty-note";
import { BUTTON_CLASS, FIELD_CLASS } from "@/components/ui/field-classes";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { WriteButton } from "@/components/write-button";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { assetUrl } from "@/lib/asset-url";
import { scriptScoreVerdict } from "@/lib/chapter-doctor";
import { channelName } from "@/lib/channel-filter";
import { narratorKindOf } from "@/lib/flow/tts-used";
import { parseId } from "@/lib/params";
import { chapterStep, type ChapterVideoState } from "@/lib/story/chapter-step";
import { HISTORY_GENRE, isHistoryStory } from "@/lib/story/history";
import { isLifeStory } from "@/lib/story/life";
import { latestCriticScores, seriesCover } from "@/lib/story/series-view";
import { listChapterRows } from "@/lib/story/service";

const BADGE_ICON_SIZE = 14;
const MAX_PLAN_COUNT = 30;
const MAX_CHAPTERS_PER_DAY = 10;

export const maxDuration = 300;

const COVER_SIZE = { width: 320, height: 180 };
const COVER_ICON_SIZE = 32;
const DEFAULT_PLAN_COUNT = 10;

/** Một bộ truyện: bìa + tên + kênh, rồi danh sách chương dạng thẻ (trạng thái, điểm Kịch bản), cài đặt thu vào mục gập. */
export default function SeriesPage({ params, searchParams }: PageProps<"/series/[id]">) {
  return (
    <Suspense fallback={<Bone className="h-96 w-full rounded-2xl" />}>
      <SeriesDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function SeriesDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: PageProps<"/series/[id]">["searchParams"] }) {
  await connection();
  const [{ id: rawId }, { tab }] = await Promise.all([params, searchParams]);
  const id = parseId(rawId);
  const [[s], list, videoRows, cover] = await Promise.all([
    db().select().from(series).where(eq(series.id, id)),
    listChapterRows(id),
    db().select({ chapterId: videos.chapterId, id: videos.id, status: videos.status, uploadStatus: videos.uploadStatus })
      .from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId)).where(eq(chapters.seriesId, id)).orderBy(asc(videos.id)),
    seriesCover(id),
  ]);
  if (!s) notFound();
  const narratorKind = narratorKindOf({ life: isLifeStory(s), history: isHistoryStory(s) });
  const scores = await latestCriticScores(list.map((c) => c.id));
  // Chương có nhiều bản (dựng lại) → lấy bản mới nhất.
  const videoByChapter = new Map<number, ChapterVideoState>(videoRows.map(({ chapterId, ...v }) => [chapterId, v]));
  const steps = list.map((c) => ({ chapter: c, step: chapterStep(c, videoByChapter.get(c.id)), score: scores.get(c.id) ?? null }))
    .map((row) => ({ ...row, scoreVerdict: row.score === null ? null : scriptScoreVerdict(row.score, narratorKind) }));
  const countOf = (label: string) => steps.filter((x) => x.step.label === label).length;
  const pendingChapters = countOf("Chờ duyệt chương");
  const failed = countOf("Video lỗi");

  return (
    <div className="page-wrap space-y-4 pb-6">
      <PageHeader title={s.title} backHref="/series" />
      <section aria-label="Giới thiệu bộ truyện" className="glass flex items-center gap-3 rounded-2xl p-3 sm:gap-4 sm:p-4">
        <div className="grid aspect-video w-28 shrink-0 place-items-center overflow-hidden rounded-xl bg-surface-3 text-muted sm:w-48">
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element -- ảnh bìa là thumbnail GitHub Release qua redirect
            <img src={assetUrl(cover.videoId, "thumbnail.jpg", cover.version)} alt="" {...COVER_SIZE} decoding="async" className="size-full object-cover" />
          ) : (
            <BookOpen size={COVER_ICON_SIZE} aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-base font-semibold leading-snug">{channelName(s.channel)}</p>
          <p className="text-base text-muted">{s.genre} · <span className="tabular-nums">{list.length}</span> chương</p>
          <div className="flex flex-wrap gap-1.5">
            {countOf("Đã đăng") > 0 && <Chip tone="ok">{countOf("Đã đăng")} đã đăng</Chip>}
            {pendingChapters > 0 && <Chip tone="warn">{pendingChapters} chờ duyệt</Chip>}
            {failed > 0 && <Chip tone="bad">{failed} lỗi</Chip>}
            <SeriesPauseControl seriesId={s.id} autopilot={s.autopilot} />
            {s.autopilot && <Chip tone="ok"><Radio size={BADGE_ICON_SIZE} className="mr-1 inline" aria-hidden="true" />Tự viết {s.chaptersPerDay}/ngày</Chip>}
          </div>
          {s.genre === HISTORY_GENRE && <Link className="inline-flex min-h-11 items-center text-base text-gold" href={`/lich-su?series=${id}`}>Kho đề tài lịch sử</Link>}
        </div>
      </section>

      <Section title={`Chương (${list.length})`}>
        <details className="group rounded-xl bg-white/[.04]">
          <summary className="flex min-h-12 cursor-pointer list-none items-center px-3 text-base font-medium [&::-webkit-details-marker]:hidden">Lên dàn ý thêm chương</summary>
          <ActionForm action={planChaptersAction.bind(null, id)} submitLabel="Lên dàn ý tiếp" pendingLabel="AI đang lên dàn ý…" className="space-y-3 p-3" buttonClassName={BUTTON_CLASS}>
            <label className="label" htmlFor="plan-count">Số chương cần dàn ý</label>
            <input id="plan-count" name="count" type="number" min={1} max={MAX_PLAN_COUNT} defaultValue={DEFAULT_PLAN_COUNT} className={FIELD_CLASS} />
          </ActionForm>
        </details>
        {list.length === 0 ? (
          <EmptyNote title="Chưa có chương nào" hint="Mở “Lên dàn ý thêm chương” để AI lên dàn ý các chương đầu." />
        ) : (
          <ul className="space-y-2">
            {steps.map(({ chapter: c, step, score, scoreVerdict }) => (
              <li key={c.id} className="space-y-2 rounded-xl border border-border bg-white/[.03] p-3">
                <Link href={`/chapters/${c.id}`} className="flex min-h-11 items-start gap-2 text-base font-semibold leading-snug hover:text-accent-2">
                  <span className="shrink-0 tabular-nums text-muted">#{c.number}</span>
                  <span className="line-clamp-2 min-w-0 break-words">{c.title}</span>
                </Link>
                <div className="flex flex-wrap items-center gap-2">
                  <Chip tone={step.tone}>{step.label}</Chip>
                  {score !== null && <Chip tone={scoreVerdict?.tone ?? "idle"}>Kịch bản {Math.round(score)}/100{scoreVerdict && ` · ${scoreVerdict.label}`}</Chip>}
                  <span className="ml-auto flex [&_a]:min-h-11 [&_button]:min-h-11 [&_a]:!text-base [&_button]:!text-base">
                    {c.status === "outline" && !videoByChapter.has(c.id)
                      ? <WriteButton chapterId={c.id} label="Viết" />
                      : step.href && <Link href={step.href} className="btn-secondary inline-flex items-center">{step.cta}</Link>}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <details open={tab === "settings"} className="group glass rounded-2xl">
        <summary className="flex min-h-14 cursor-pointer list-none items-center px-4 text-xl font-bold [&::-webkit-details-marker]:hidden">Cài đặt bộ truyện</summary>
        <ActionForm action={updateSeriesAction.bind(null, id)} submitLabel="Lưu cài đặt" className="space-y-4 border-t border-border p-4" buttonClassName={`${BUTTON_CLASS} w-full sm:w-auto`}>
          <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
            <div>
              <label className="label" htmlFor="title">Tên truyện</label>
              <input id="title" name="title" className={FIELD_CLASS} defaultValue={s.title} />
            </div>
            <div>
              <label className="label" htmlFor="targetWords">Từ mỗi chương</label>
              <input id="targetWords" name="targetWords" type="number" className={FIELD_CLASS} defaultValue={s.targetWords} />
            </div>
          </div>
          <div className="space-y-1 text-base">
            <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="autopilot" defaultChecked={s.autopilot} className="size-5" /> Tự chạy: mỗi ngày tự viết chương mới</label>
            <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="autoApprove" defaultChecked={s.autoApprove} className="size-5" /> Tự duyệt và dựng (không cần đọc)</label>
            <label className="flex min-h-11 flex-wrap items-center gap-2">Tối đa
              <input name="chaptersPerDay" type="number" min={1} max={MAX_CHAPTERS_PER_DAY} defaultValue={s.chaptersPerDay} className={`${FIELD_CLASS} !w-20`} aria-label="Số chương mỗi ngày" /> chương mỗi ngày</label>
          </div>
          <Field name="premise" label="Cốt truyện" rows={3} value={s.premise} />
          <Field name="style" label="Giọng văn" rows={2} value={s.style} />
          <Field name="bible" label="Bối cảnh, nhân vật, luật kênh" rows={10} value={s.bible} />
        </ActionForm>
      </details>
    </div>
  );
}

function Field({ name, label, rows, value }: { name: string; label: string; rows: number; value: string }) {
  return (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <textarea id={name} name={name} rows={rows} className="field !text-base" defaultValue={value} />
    </div>
  );
}
