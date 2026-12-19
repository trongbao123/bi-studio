import { Search } from "lucide-react";
import Link from "next/link";
import { channelName } from "@/lib/channel-filter";
import { ACTIVE_CHANNELS } from "@/lib/story-flow/board";
import { FLAG_ON, MAX_SEARCH_LENGTH, SEARCH_ICON_SIZE, STORIES_PATH } from "./constants/stories.constant";
import { StoriesParam } from "./enums/StoriesParam.enum";
import { storiesHref, type StoriesQuery } from "./story-board-view";

/** Chip lọc dùng chung. */
const CHIP_BASE_CLASS = "inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-[14px] font-semibold";

/** Chip đang chọn. */
const CHIP_SELECTED_CLASS = "bg-[var(--btn,#6a45f5)] text-white";

/** Chip chưa chọn. */
const CHIP_IDLE_CLASS = "text-muted hover:text-foreground";

/** Thuộc tính thanh lọc. */
interface FilterBarProps {
  /** Bộ lọc hiện tại. */
  query: StoriesQuery;
  /** Số việc cần làm theo kênh. */
  needsByChannel: Map<string, number>;
}

/**
 * Huy hiệu số việc cần làm; ẩn khi bằng 0.
 * @param props - số việc
 * @returns huy hiệu hoặc null
 */
function CountBadge(props: { count: number }) {
  if (props.count === 0) {
    return null;
  }

  return <span className="grid h-6 min-w-6 place-items-center rounded-full bg-[#e5484d] px-1.5 text-[14px] font-bold text-white tabular-nums">{props.count}</span>;
}

/**
 * Nút chọn kênh.
 * @param props - bộ lọc, kênh (null = cả hai), nhãn, số việc
 * @returns chip liên kết
 */
function ChannelChip(props: { query: StoriesQuery; channel: string | null; label: string; count: number }) {
  const { query, channel, label, count } = props;
  const isSelected = query.channel === channel;
  const chipClass = isSelected ? CHIP_SELECTED_CLASS : CHIP_IDLE_CLASS;

  return (
    <Link href={storiesHref(query, { channel })} aria-current={isSelected ? "page" : undefined} className={`${CHIP_BASE_CLASS} ${chipClass}`}>
      {label} <CountBadge count={count} />
    </Link>
  );
}

/**
 * Nhóm chip kênh: cả hai kênh và từng kênh đang chạy, kèm số việc cần làm.
 * @param props - thanh lọc
 * @returns thanh chọn kênh
 */
function ChannelTabs(props: FilterBarProps) {
  const { query, needsByChannel } = props;
  const totalNeeds = [...needsByChannel.values()].reduce((sum, count) => sum + count, 0);

  return (
    <nav aria-label="Lọc theo kênh" className="flex gap-1 rounded-xl border border-border bg-[var(--panel,#12141f)] p-1">
      <ChannelChip query={query} channel={null} label="Cả 2 kênh" count={totalNeeds} />
      {ACTIVE_CHANNELS.map((channel) => (
        <ChannelChip key={channel} query={query} channel={channel} label={channelName(channel)} count={needsByChannel.get(channel) ?? 0} />
      ))}
    </nav>
  );
}

/**
 * Ô tìm theo tên chương, giữ các bộ lọc khác bằng ô ẩn.
 * @param props - bộ lọc hiện tại
 * @returns form tìm
 */
function SearchForm(props: { query: StoriesQuery }) {
  const { query } = props;

  return (
    <form action={STORIES_PATH} className="relative ml-auto w-full max-w-sm">
      {query.channel && <input type="hidden" name={StoriesParam.Channel} value={query.channel} />}
      {query.onlyMine && <input type="hidden" name={StoriesParam.Mine} value={FLAG_ON} />}
      {query.paused && <input type="hidden" name={StoriesParam.Paused} value={FLAG_ON} />}
      {query.showDone && <input type="hidden" name={StoriesParam.Done} value={FLAG_ON} />}
      <Search size={SEARCH_ICON_SIZE} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
      <input type="search" name={StoriesParam.Search} defaultValue={query.search} maxLength={MAX_SEARCH_LENGTH} placeholder="Tìm theo tên chương…" aria-label="Tìm theo tên chương"
        className="min-h-10 w-full rounded-xl border border-border bg-[var(--panel,#12141f)] pr-3 pl-9 text-[14px] text-foreground placeholder:text-muted" />
    </form>
  );
}

/**
 * Thanh lọc: kênh, "chỉ việc cần tôi", ô tìm tên.
 * @param props - bộ lọc và số việc theo kênh
 * @returns thanh lọc
 */
export function FilterBar(props: FilterBarProps) {
  const { query } = props;
  const mineClass = query.onlyMine
    ? "border-[var(--btn,#6a45f5)] bg-[var(--btn,#6a45f5)]/25 text-foreground"
    : "border-[var(--border-strong,rgba(148,163,255,.24))] text-muted";

  return (
    <div className="flex flex-wrap items-center gap-3">
      {!query.paused && <ChannelTabs {...props} />}
      <Link href={storiesHref(query, { onlyMine: !query.onlyMine })} aria-pressed={query.onlyMine}
        className={`inline-flex min-h-10 items-center rounded-xl border px-4 text-[14px] font-semibold ${mineClass}`}>
        Chỉ việc cần tôi
      </Link>
      <SearchForm query={query} />
    </div>
  );
}
