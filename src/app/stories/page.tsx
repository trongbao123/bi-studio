import { BookOpen, Columns3, Plus, Table2 } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { cachedSeriesCards } from "@/lib/cached";
import { ACTIVE_CHANNELS, loadStoryBoard, type StoryRow } from "@/lib/story-flow/board";
import { STAGE_LABELS, STORY_STAGES } from "@/lib/story-flow/flow";
import type { SeriesCard } from "@/lib/studio";
import { NEW_SERIES_HREF, STORIES_PATH, TAB_LABELS, TAB_ORDER } from "./constants/stories.constant";
import { ShelfFilter } from "./enums/ShelfFilter.enum";
import { StoriesView } from "./enums/StoriesView.enum";
import { StoryTab } from "./enums/StoryTab.enum";
import { FilterBar } from "./filter-bar";
import { countPausedChannels } from "./paused-channels";
import { ShelfCard } from "./shelf-card";
import { matchesShelfFilter, tabCounts } from "./shelf-view";
import { loadSeriesViews } from "./series-views";
import type { SeriesInsight } from "./shelf-view";
import { StoriesKpiRow } from "./stories-kpi-row";
import { loadStoriesKpi } from "./stories-kpi";
import { StoryBoardRow } from "./story-board-row";
import { countNeedsByChannel, filterRows, kpiChannels, matchesSearch, parseStoriesQuery, storiesHref, type StoriesQuery } from "./story-board-view";
import { BOARD_GRID_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "./story-style";

/** Cỡ biểu tượng nút. */
const ICON_SIZE = 16;

/** Cỡ biểu tượng trạng thái rỗng. */
const EMPTY_ICON_SIZE = 24;

/** Chip lọc của Kệ theo thứ tự hiển thị. */
const SHELF_CHIPS: readonly { filter: ShelfFilter; label: string }[] = [
  { filter: ShelfFilter.All, label: "Tất cả" },
  { filter: ShelfFilter.Mine, label: "Có việc cần bạn" },
  { filter: ShelfFilter.Autowrite, label: "Đang tự viết" },
  { filter: ShelfFilter.Paused, label: "Tạm dừng" },
  { filter: ShelfFilter.Done, label: "Hoàn thành" },
];

/** Lớp chung của thẻ trang. */
const PANEL_CLASS = "rounded-[var(--r-card,16px)] border border-[var(--line,#232835)] bg-[var(--panel,#12151c)]";

/**
 * Dòng tiêu đề sáu cột bước, đặt một lần.
 * @returns dòng tiêu đề
 */
function ColumnHeader() {
  return (
    <div className={`${BOARD_GRID_CLASS} hidden border-b border-border bg-[var(--panel-2,#181c26)] py-3 pl-5 text-[14px] font-semibold text-muted`} aria-hidden="true">
      <span>Chương</span>
      {STORY_STAGES.map((stage, index) => <span key={stage} className="text-center">{`${index + 1}. ${STAGE_LABELS[stage]}`}</span>)}
      <span />
    </div>
  );
}

/**
 * Trạng thái không có hàng nào khớp bộ lọc.
 * @returns khối thông báo kèm nút Xem tất cả
 */
function NoMatch() {
  return (
    <div className="px-5 py-16 text-center">
      <h2 className="text-[16px] font-bold">Không có chương nào khớp</h2>
      <p className="mt-1 mb-4 text-[14px] text-muted">Thử bỏ bớt bộ lọc hoặc đổi từ khoá.</p>
      <Link href={STORIES_PATH} className={SECONDARY_BUTTON_CLASS}>Xem tất cả</Link>
    </div>
  );
}

/**
 * Trạng thái chưa có chương nào ở các kênh đang xem.
 * @returns khối thông báo
 */
function EmptyBoard() {
  return (
    <div className="px-5 py-16 text-center">
      <h2 className="text-[16px] font-bold">Chưa có chương nào</h2>
      <p className="mt-1 text-[14px] text-muted">Lên dàn ý chương mới để bắt đầu.</p>
    </div>
  );
}

/**
 * Nút chuyển giữa kênh đang chạy và kênh đã dừng.
 * @param props - bộ lọc và số kênh đã dừng
 * @returns nút hoặc null khi không có kênh dừng
 */
function PausedToggle(props: { query: StoriesQuery; pausedCount: number }) {
  const { query, pausedCount } = props;
  if (query.paused) {
    return <Link href={STORIES_PATH} className={SECONDARY_BUTTON_CLASS}>← Về kênh đang chạy</Link>;
  }

  if (pausedCount === 0) {
    return null;
  }

  return <Link href={storiesHref(query, { paused: true, channel: null })} className={SECONDARY_BUTTON_CLASS}>{`Xem ${pausedCount} kênh đã dừng ›`}</Link>;
}

/**
 * Đầu trang: tiêu đề, đổi kiểu xem và nút Truyện mới.
 * @param props - tiêu đề, bộ lọc, số bộ
 * @returns đầu trang
 */
function PageTop(props: { title: string; query: StoriesQuery; seriesCount: number; needCount: number }) {
  const { title, query, seriesCount, needCount } = props;
  const viewClass = (view: StoriesView) => (query.view === view ? "bg-[var(--sel,rgba(124,92,255,.18))] text-foreground" : "text-muted");

  return (
    <header className="flex flex-wrap items-end gap-4">
      <div className="min-w-0 flex-1">
        <h1 className="text-[30px] leading-tight font-bold">{title}</h1>
        <p className="text-[13.5px] text-muted">{`${seriesCount} bộ · ${needCount} chương cần bạn`}</p>
      </div>
      <nav aria-label="Kiểu xem" className={`flex gap-1 p-1 ${PANEL_CLASS} !rounded-[var(--r-box,12px)]`}>
        <Link href={storiesHref(query, { view: StoriesView.Shelf })} aria-current={query.view === StoriesView.Shelf ? "page" : undefined} className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-[14px] font-semibold ${viewClass(StoriesView.Shelf)}`}><Columns3 size={ICON_SIZE} aria-hidden="true" />Kệ truyện</Link>
        <Link href={storiesHref(query, { view: StoriesView.Table })} aria-current={query.view === StoriesView.Table ? "page" : undefined} className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-[14px] font-semibold ${viewClass(StoriesView.Table)}`}><Table2 size={ICON_SIZE} aria-hidden="true" />Bảng chương</Link>
      </nav>
      <Link href={NEW_SERIES_HREF} className={`${PRIMARY_BUTTON_CLASS} min-h-11 gap-1.5 px-5`}><Plus size={ICON_SIZE} aria-hidden="true" />Truyện mới</Link>
    </header>
  );
}

/**
 * Tab theo trách nhiệm kèm số chương.
 * @param props - bộ lọc và số chương theo tab
 * @returns thanh tab
 */
function TabBar(props: { query: StoriesQuery; counts: Record<StoryTab, number> }) {
  const { query, counts } = props;

  return (
    <nav aria-label="Lọc theo trách nhiệm" className={`flex gap-1 p-1 ${PANEL_CLASS} !rounded-[var(--r-box,12px)]`}>
      {TAB_ORDER.map((tab) => {
        const isSelected = query.tab === tab;
        const selectedClass = isSelected ? "bg-[var(--sel,rgba(124,92,255,.18))] text-foreground" : "text-muted";

        return (
          <Link key={tab} href={storiesHref(query, { tab })} aria-current={isSelected ? "page" : undefined} className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-[14px] font-semibold ${selectedClass}`}>
            {TAB_LABELS[tab]} <span className="tabular-nums text-muted">{counts[tab]}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * Chip lọc của Kệ.
 * @param props - bộ lọc hiện tại
 * @returns hàng chip
 */
function ShelfChips(props: { query: StoriesQuery }) {
  const { query } = props;

  return (
    <nav aria-label="Lọc bộ truyện" className="flex flex-wrap gap-2">
      {SHELF_CHIPS.map(({ filter, label }) => {
        const isSelected = query.shelf === filter;
        const selectedClass = isSelected ? "border-[var(--accent,#7c5cff)] bg-[var(--sel,rgba(124,92,255,.18))] text-foreground" : "border-[var(--line,#232835)] text-muted";

        return <Link key={filter} href={storiesHref(query, { shelf: filter })} aria-current={isSelected ? "page" : undefined} className={`inline-flex min-h-10 items-center rounded-full border px-4 text-[14px] font-semibold ${selectedClass}`}>{label}</Link>;
      })}
    </nav>
  );
}

/**
 * Kệ truyện: lưới thẻ bộ truyện.
 * @param props - bộ truyện và chương theo bộ
 * @returns lưới hoặc trạng thái rỗng
 */
function Shelf(props: { cards: SeriesCard[]; rowsBySeries: Map<number, StoryRow[]>; insights: Map<number, SeriesInsight> }) {
  if (props.cards.length === 0) {
    return (
      <div className={`${PANEL_CLASS} px-5 py-16 text-center`}>
        <BookOpen size={EMPTY_ICON_SIZE} className="mx-auto mb-3 text-muted" aria-hidden="true" />
        <h2 className="text-[15px] font-bold">Chưa có bộ truyện nào</h2>
        <Link href={NEW_SERIES_HREF} className={`${PRIMARY_BUTTON_CLASS} mt-4`}>Tạo truyện đầu tiên</Link>
      </div>
    );
  }

  return (
    <ul className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,520px),1fr))]">
      {props.cards.map((card) => <li key={card.id}><ShelfCard card={card} rows={props.rowsBySeries.get(card.id) ?? []} insight={props.insights.get(card.id) ?? null} /></li>)}
    </ul>
  );
}

/**
 * Bảng chương theo tab đang chọn.
 * @param props - hàng, bộ lọc, thời gian
 * @returns bảng
 */
function ChapterTable(props: { rows: StoryRow[]; hasAny: boolean; now: Date }) {
  const { rows, hasAny, now } = props;

  return (
    <div className={`overflow-x-auto ${PANEL_CLASS}`}>
      <div className="md:min-w-[1180px]">
        <ColumnHeader />
        {!hasAny && <EmptyBoard />}
        {hasAny && rows.length === 0 && <NoMatch />}
        <ul>{rows.map((row) => <StoryBoardRow key={row.chapterId} row={row} now={now} />)}</ul>
      </div>
    </div>
  );
}

/**
 * Truyện: Kệ bìa hoặc Bảng chương, tab theo trách nhiệm, KPI.
 * @param props - tham số địa chỉ của Next
 * @returns trang Truyện
 */
export default async function StoriesPage(props: PageProps<"/stories">) {
  await connection();
  const now = new Date();
  const query = parseStoriesQuery(await props.searchParams, ACTIVE_CHANNELS);
  const [allRows, pausedCount, cards] = await Promise.all([
    loadStoryBoard({ channel: null, paused: query.paused }), countPausedChannels(), cachedSeriesCards(null),
  ]);
  const channelRows = allRows.filter((row) => !query.channel || row.channel === query.channel);
  const needsByChannel = countNeedsByChannel(allRows);
  const counts = tabCounts(channelRows);
  const tableRows = filterRows(allRows, query);
  const isActiveCard = (card: SeriesCard) => ACTIVE_CHANNELS.includes(card.channel) !== query.paused && (!query.channel || card.channel === query.channel);
  const rowsBySeries = Map.groupBy(channelRows, (row) => row.seriesId);
  const isTitleMatch = (card: SeriesCard) => matchesSearch(card.title, query.search);
  const isShelfMatch = (card: SeriesCard) => matchesShelfFilter(query.shelf, card, rowsBySeries.get(card.id) ?? []);
  const visibleCards = cards.filter(isActiveCard).filter(isTitleMatch).filter(isShelfMatch);
  const isShelf = query.view === StoriesView.Shelf;
  const insightsLoad = isShelf ? loadSeriesViews() : Promise.resolve(new Map<number, SeriesInsight>());
  const kpiLoad = loadStoriesKpi(channelRows, now, kpiChannels(query, ACTIVE_CHANNELS));
  const [kpi, seriesInsights] = await Promise.all([kpiLoad, insightsLoad]);
  const title = query.paused ? "Truyện · kênh đã dừng" : "Truyện";

  return (
    <div className="page-wrap space-y-5 pb-10">
      <PageTop title={title} query={query} seriesCount={visibleCards.length} needCount={counts[StoryTab.Mine]} />
      <StoriesKpiRow kpi={kpi} counts={counts} />
      <div className="flex flex-wrap items-center gap-3">
        {!isShelf && <TabBar query={query} counts={counts} />}
        <FilterBar query={query} needsByChannel={needsByChannel} />
      </div>
      {isShelf && <ShelfChips query={query} />}
      {isShelf && <Shelf cards={visibleCards} rowsBySeries={rowsBySeries} insights={seriesInsights} />}
      {!isShelf && <ChapterTable rows={tableRows} hasAny={allRows.length > 0} now={now} />}
      <PausedToggle query={query} pausedCount={pausedCount} />
    </div>
  );
}
