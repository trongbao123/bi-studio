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
import { scriptScoreVerdict } from "@/lib/chapter-doctor";
import { channelName } from "@/lib/channel-filter";
import { narratorKindOf } from "@/lib/flow/tts-used";
import { parseId } from "@/lib/params";
import { chapterStep, type ChapterVideoState } from "@/lib/story/chapter-step";
import { HISTORY_GENRE, isHistoryStory } from "@/lib/story/history";
import { isLifeStory } from "@/lib/story/life";
import { isDetectiveStory } from "@/lib/detective/detective-story";
import { hasOwnRenderer, isFootballStory } from "@/lib/football/football-story";
import { latestCriticScores, seriesCover } from "@/lib/story/series-view";
import { webWritingChapterIds } from "@/lib/story-flow/board";
import { loadActiveWriteProgress } from "@/lib/story/write-progress-query";
import { listChapterRows } from "@/lib/story/service";
import { ProgressBucket } from "@/app/stories/enums/ProgressBucket.enum";
import { WORD_COUNT_FORMAT } from "@/app/stories/constants/stories.constant";
import { ProgressBar } from "@/app/stories/progress-bar";
import { loadSeriesViews } from "@/app/stories/series-views";
import { averageScore, coverUrlOf, kanbanBucketOf, needsOwner, progressFromBuckets } from "@/app/stories/shelf-view";
import { matchesSearch } from "@/app/stories/story-board-view";
import { MetricTone } from "@/lib/studio/enums/MetricTone.enum";
import { TONE_COLOR } from "@/lib/studio/constants/metric-tone.constant";
import { ctrTone, percentText, retentionTone } from "@/lib/studio/metric-tone";
import { BoardToolbar } from "./board-toolbar";
import { parseBoardQuery } from "./board-query";
import { BoardView } from "./enums/BoardView.enum";
import { KanbanView, TableView, type BoardChapter } from "./chapter-board";

/** Cỡ biểu tượng chip. */
const BADGE_ICON_SIZE = 14;
/** Lớp thẻ nền của trang bộ truyện. */
const PANEL = "rounded-[var(--r-card,16px)] border border-[var(--line,#232835)] bg-[var(--panel,#12151c)]";

/**
 * Lớp của nút tab.
 * @param isSelected - tab đang chọn
 * @returns chuỗi lớp
 */
function tabClass(isSelected: boolean): string {
  const selected = isSelected ? "bg-[var(--sel,rgba(124,92,255,.18))] text-foreground" : "text-muted";

  return `inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-[14px] font-semibold ${selected}`;
}

/**
 * Thẻ một chỉ số của bộ.
 * @param props - nhãn, giá trị và mức tô màu
 * @returns thẻ
 */
function Kpi(props: { label: string; value: string; tone?: MetricTone }) {
  const color = TONE_COLOR[props.tone ?? MetricTone.None];

  return (
    <div className={`${PANEL} p-5`}>
      <p className="text-[13.5px] text-muted">{props.label}</p>
      <p className="mt-1 text-[30px] leading-tight font-bold tabular-nums" style={{ color }}>{props.value}</p>
    </div>
  );
}
const MAX_PLAN_COUNT = 30;
const MAX_CHAPTERS_PER_DAY = 10;

export const maxDuration = 300;

const COVER_ICON_SIZE = 32;
/** Chiều rộng ảnh bìa (px). */
const COVER_WIDTH = 160;

/** Chiều cao ảnh bìa (px), tỉ lệ 3:4. */
const COVER_HEIGHT = 213;
const DEFAULT_PLAN_COUNT = 10;

/**
 * Một bộ truyện: bìa, tiến độ, KPI, rồi chương dạng Kanban hoặc Bảng (lọc việc cần tôi, tìm tên); tab Cài đặt riêng.
 * @param props - tham số địa chỉ của Next
 * @returns trang bộ truyện
 */
export default function SeriesPage({ params, searchParams }: PageProps<"/series/[id]">) {
  return (
    <Suspense fallback={<Bone className="h-96 w-full rounded-2xl" />}>
      <SeriesDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}

function emptyChaptersHint(story: { genre: string; channel: string }): string {
  if (isFootballStory(story)) {
    return "Kênh bóng đá tự tạo bản tin sáng và tối khi bộ đang tự chạy.";
  }

  if (isDetectiveStory(story)) {
    return "Video trinh thám dựng xong sẽ tự hiện ở đây.";
  }

  return "Mở “Lên dàn ý thêm chương” để AI lên dàn ý các chương đầu.";
}

async function SeriesDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: PageProps<"/series/[id]">["searchParams"] }) {
  await connection();
  const [{ id: rawId }, { tab, view, mine, q }] = await Promise.all([params, searchParams]);
  const id = parseId(rawId);
  const [[s], list, videoRows, cover] = await Promise.all([
    db().select().from(series).where(eq(series.id, id)),
    listChapterRows(id),
    db().select({ chapterId: videos.chapterId, id: videos.id, status: videos.status, uploadStatus: videos.uploadStatus })
      .from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId)).where(eq(chapters.seriesId, id)).orderBy(asc(videos.id)),
    seriesCover(id),
  ]);
  if (!s) notFound();
  const ownRenderer = hasOwnRenderer(s);
  const emptyHint = emptyChaptersHint(s);
  const narratorKind = narratorKindOf({ life: isLifeStory(s), history: isHistoryStory(s) });
  const chapterIds = list.map((c) => c.id);
  const [scores, activeWriting] = await Promise.all([latestCriticScores(chapterIds), loadActiveWriteProgress()]);
  const webWritingIds = await webWritingChapterIds(new Date());
  const progressIds = activeWriting.map((item) => item.chapterId);
  const writingIds = new Set([...progressIds, ...webWritingIds]);
  // Chương có nhiều bản (dựng lại) → lấy bản mới nhất.
  const videoByChapter = new Map<number, ChapterVideoState>(videoRows.map(({ chapterId, ...v }) => [chapterId, v]));
  const steps = list.map((c) => ({ chapter: c, step: chapterStep(c, videoByChapter.get(c.id)), score: scores.get(c.id) ?? null }))
    .map((row) => ({ ...row, scoreVerdict: row.score === null ? null : scriptScoreVerdict(row.score, narratorKind) }));

  const isSettings = tab === "settings";
  const query = parseBoardQuery({ view, mine, q });
  const toBoardChapter = (row: typeof steps[number]): BoardChapter => {
    const video = videoByChapter.get(row.chapter.id) ?? null;
    const isWriting = writingIds.has(row.chapter.id);
    const bucket = kanbanBucketOf({ chapterStatus: row.chapter.status, video, isWriting });

    const canWrite = !ownRenderer && bucket === ProgressBucket.Outline;

    return { chapter: row.chapter, step: row.step, score: row.score, verdict: row.scoreVerdict, bucket, canWrite };
  };
  const items = steps.map(toBoardChapter);
  const videoOf = (item: BoardChapter) => videoByChapter.get(item.chapter.id) ?? null;
  const isMine = (item: BoardChapter) => needsOwner({ chapterStatus: item.chapter.status, video: videoOf(item) });
  const mineCount = items.filter(isMine).length;
  const visibleItems = items.filter((item) => matchesSearch(item.chapter.title, query.search) && (!query.onlyMine || isMine(item)));
  const itemBuckets = items.map((item) => item.bucket);
  const progress = progressFromBuckets(itemBuckets);
  const knownScores = steps.flatMap((x) => (x.score === null ? [] : [x.score]));
  const average = averageScore(knownScores);
  const coverSrc = cover ? coverUrlOf({ coverVideoId: cover.videoId, coverVersion: cover.version }) : null;
  const metrics = (await loadSeriesViews()).get(id) ?? null;

  return (
    <div className="page-wrap space-y-5 pb-8">
      <PageHeader title={s.title} backHref="/stories" />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section aria-label="Giới thiệu bộ truyện" className={`${PANEL} flex gap-5 p-5`}>
          <div className="relative grid aspect-[3/4] w-40 shrink-0 place-items-center overflow-hidden rounded-[var(--r-cover,6px)] bg-[var(--panel-2,#181c26)] text-muted">
            {coverSrc ? (
              // eslint-disable-next-line @next/next/no-img-element -- ảnh bìa là thumbnail GitHub Release qua redirect
              <img src={coverSrc} alt="" width={COVER_WIDTH} height={COVER_HEIGHT} decoding="async" className="size-full object-cover" />
            ) : (
              <BookOpen size={COVER_ICON_SIZE} aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-3">
            <p className="text-[15px] font-semibold">{channelName(s.channel)} <span className="font-normal text-muted">· {s.genre} · <span className="tabular-nums">{list.length}</span> chương</span></p>
            <div className="flex flex-wrap gap-1.5">
              {s.autopilot && <Chip tone="ok"><Radio size={BADGE_ICON_SIZE} className="mr-1 inline" aria-hidden="true" />Tự viết {s.chaptersPerDay}/ngày</Chip>}
            </div>
            <p className="line-clamp-3 text-[13.5px] text-muted">{s.premise}</p>
            <p className="text-[13.5px] text-muted">Mỗi chương <span className="tabular-nums text-foreground">{s.targetWords.toLocaleString("vi-VN")}</span> từ</p>
            {list.length > 0 && <ProgressBar progress={progress} total={list.length} />}
            <SeriesPauseControl seriesId={s.id} autopilot={s.autopilot} />
            {s.genre === HISTORY_GENRE && <Link className="inline-flex min-h-11 items-center text-[15px] text-gold" href={`/lich-su?series=${id}`}>Kho đề tài lịch sử</Link>}
          </div>
        </section>
        <section aria-label="Số liệu bộ" className="grid grid-cols-2 gap-4">
          <Kpi label="Chương đã đăng" value={`${progress[ProgressBucket.Published]}/${list.length}`} />
          <Kpi label="Lượt xem 28 ngày" value={metrics?.views == null ? "—" : WORD_COUNT_FORMAT.format(metrics.views)} />
          <Kpi label="CTR của bộ" value={percentText(metrics?.ctr ?? null)} tone={ctrTone(metrics?.ctr ?? null)} />
          <Kpi label="Giữ chân phút 2" value={percentText(metrics?.min2 ?? null)} tone={retentionTone(metrics?.min2 ?? null)} />
        </section>
      </div>

      <nav aria-label="Phần của bộ truyện" className={`${PANEL} flex w-fit gap-1 p-1 !rounded-[var(--r-box,12px)]`}>
        <Link href={`/series/${id}`} aria-current={isSettings ? undefined : "page"} className={tabClass(!isSettings)}>Chương <span className="tabular-nums text-muted">{list.length}</span></Link>
        <Link href={`/series/${id}?tab=settings`} aria-current={isSettings ? "page" : undefined} className={tabClass(isSettings)}>Cài đặt</Link>
      </nav>

      {!isSettings && (
        <Section title={`Chương (${list.length}) · điểm Doctor trung bình ${average ?? "—"}`}>
          <BoardToolbar seriesId={id} query={query} mineCount={mineCount} />
          {!ownRenderer && <details className="group rounded-xl bg-white/[.04]">
            <summary className="flex min-h-12 cursor-pointer list-none items-center px-3 text-base font-medium [&::-webkit-details-marker]:hidden">Lên dàn ý thêm chương</summary>
            <ActionForm action={planChaptersAction.bind(null, id)} submitLabel="Lên dàn ý tiếp" pendingLabel="AI đang lên dàn ý…" className="space-y-3 p-3" buttonClassName={BUTTON_CLASS}>
              <label className="label" htmlFor="plan-count">Số chương cần dàn ý</label>
              <input id="plan-count" name="count" type="number" min={1} max={MAX_PLAN_COUNT} defaultValue={DEFAULT_PLAN_COUNT} className={FIELD_CLASS} />
            </ActionForm>
          </details>}
          {list.length === 0 && <EmptyNote title="Chưa có chương nào" hint={emptyHint} />}
          {list.length > 0 && visibleItems.length === 0 && <EmptyNote title="Không có chương nào khớp" hint="Bỏ bớt bộ lọc hoặc đổi từ khoá." />}
          {visibleItems.length > 0 && query.view === BoardView.Kanban && <KanbanView items={visibleItems} />}
          {visibleItems.length > 0 && query.view === BoardView.Table && <TableView items={visibleItems} />}
        </Section>
      )}

      {isSettings && <section aria-label="Cài đặt bộ truyện" className="glass rounded-2xl">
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
      </section>}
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
