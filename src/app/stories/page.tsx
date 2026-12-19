import Link from "next/link";
import { connection } from "next/server";
import { ACTIVE_CHANNELS, loadStoryBoard, type StoryRow } from "@/lib/story-flow/board";
import { STAGE_LABELS, STORY_STAGES } from "@/lib/story-flow/flow";
import { GROUP_ORDER, GROUP_TITLES, PLAN_OUTLINE_HREF, STORIES_PATH } from "./constants/stories.constant";
import { RowGroup } from "./enums/RowGroup.enum";
import { FilterBar } from "./filter-bar";
import { countPausedChannels } from "./paused-channels";
import { StoryBoardRow } from "./story-board-row";
import { countNeedsByChannel, filterRows, groupRows, parseStoriesQuery, storiesHref, type StoriesQuery } from "./story-board-view";
import { BOARD_GRID_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "./story-style";

/** Thuộc tính một nhóm hàng. */
interface GroupSectionProps {
  /** Bây giờ, để ghi hạn. */
  now: Date;
  /** Nhóm. */
  group: RowGroup;
  /** Hàng trong nhóm. */
  rows: StoryRow[];
  /** Bộ lọc hiện tại. */
  query: StoriesQuery;
}

/**
 * Dòng tiêu đề sáu cột bước, đặt một lần.
 * @returns dòng tiêu đề
 */
function ColumnHeader() {
  return (
    <div className={`${BOARD_GRID_CLASS} hidden border-b border-border bg-[var(--panel-2,#181a28)] py-3 pl-5 text-[14px] font-semibold text-muted`} aria-hidden="true">
      <span>Chương</span>
      {STORY_STAGES.map((stage, index) => <span key={stage} className="text-center">{`${index + 1}. ${STAGE_LABELS[stage]}`}</span>)}
      <span />
    </div>
  );
}

/**
 * Một nhóm hàng; nhóm Đã đăng gấp lại cho tới khi bấm mở.
 * @param props - nhóm, hàng, bộ lọc
 * @returns nhóm hoặc null khi rỗng
 */
function GroupSection(props: GroupSectionProps) {
  const { group, rows, query, now } = props;
  if (rows.length === 0) {
    return null;
  }

  const isDoneGroup = group === RowGroup.Done;
  const isFolded = isDoneGroup && !query.showDone;
  const toggleHref = storiesHref(query, { showDone: !query.showDone });
  const toggleLabel = query.showDone ? "Gấp lại" : `Mở ${rows.length} chương đã đăng`;

  return (
    <section aria-label={GROUP_TITLES[group]}>
      <div className="flex items-center gap-3 border-t border-border bg-white/[.02] px-5 py-3">
        <span className="grid h-6 min-w-6 place-items-center rounded-md bg-white/10 px-1.5 text-[14px] font-bold tabular-nums">{rows.length}</span>
        <h2 className="text-[16px] font-bold">{GROUP_TITLES[group]}</h2>
        {isDoneGroup && <Link href={toggleHref} className={`${SECONDARY_BUTTON_CLASS} ml-auto !min-h-9`}>{toggleLabel}</Link>}
      </div>
      {!isFolded && <ul>{rows.map((row) => <StoryBoardRow key={row.chapterId} row={row} now={now} />)}</ul>}
    </section>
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
 * Đầu trang: tiêu đề, một câu hướng dẫn và nút lên dàn ý chương mới.
 * @param props - tiêu đề
 * @returns đầu trang
 */
function PageTop(props: { title: string }) {
  return (
    <header className="flex items-end gap-4">
      <div className="min-w-0 flex-1">
        <h1 className="text-[26px] leading-tight font-bold">{props.title}</h1>
        <p className="text-[14px] text-muted">Mỗi chương một hàng. Ô tô màu là bước đang chờ, nút bên phải là việc tiếp theo.</p>
      </div>
      <Link href={PLAN_OUTLINE_HREF} className={`${PRIMARY_BUTTON_CLASS} min-h-12 px-5 text-[16px]`}>+ Lên dàn ý chương mới</Link>
    </header>
  );
}

/**
 * Truyện: mỗi chương một hàng sáu bước, nhóm theo ai đang cầm bóng.
 * @param props - tham số địa chỉ của Next
 * @returns trang Truyện
 */
export default async function StoriesPage(props: PageProps<"/stories">) {
  await connection();
  const now = new Date();
  const query = parseStoriesQuery(await props.searchParams, ACTIVE_CHANNELS);
  const [allRows, pausedCount] = await Promise.all([loadStoryBoard({ channel: null, paused: query.paused }), countPausedChannels()]);
  const needsByChannel = countNeedsByChannel(allRows);
  const visibleRows = filterRows(allRows, query);
  const grouped = groupRows(visibleRows);
  const title = query.paused ? "Truyện · kênh đã dừng" : "Truyện";
  const hasNoMatch = allRows.length > 0 && visibleRows.length === 0;

  return (
    <div className="page-wrap space-y-5 pb-10">
      <PageTop title={title} />
      {query.paused && <PausedToggle query={query} pausedCount={pausedCount} />}
      <FilterBar query={query} needsByChannel={needsByChannel} />
      <div className="overflow-x-auto rounded-2xl border border-border bg-[var(--panel,#12141f)]">
        <div className="md:min-w-[1180px]">
          <ColumnHeader />
          {hasNoMatch && <NoMatch />}
          {allRows.length === 0 && <EmptyBoard />}
          {GROUP_ORDER.map((group) => <GroupSection key={group} group={group} rows={grouped[group]} query={query} now={now} />)}
        </div>
      </div>
      {!query.paused && <PausedToggle query={query} pausedCount={pausedCount} />}
    </div>
  );
}
