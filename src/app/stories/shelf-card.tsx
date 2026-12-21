import { BookOpen, Radio } from "lucide-react";
import Link from "next/link";
import { SeriesPauseControl } from "@/components/series-pause-control";
import { channelName } from "@/lib/channel-filter";
import type { StoryRow } from "@/lib/story-flow/board";
import type { SeriesCard } from "@/lib/studio";
import { BUCKET_STYLE, WORD_COUNT_FORMAT } from "./constants/stories.constant";
import { coverUrlOf, nextTaskOf, progressOf, type SeriesInsight } from "./shelf-view";
import { ProgressBar } from "./progress-bar";
import { PRIMARY_BUTTON_CLASS } from "./story-style";

/** Chiều rộng bìa (px). */
const COVER_WIDTH = 132;

/** Chiều cao bìa (px), tỉ lệ 3:4. */
const COVER_HEIGHT = 176;

/** Cỡ biểu tượng bìa trống. */
const COVER_ICON_SIZE = 28;

/** Cỡ biểu tượng chip tự viết. */
const CHIP_ICON_SIZE = 13;

/** Màu chấm của kênh. */
const CHANNEL_DOT: Record<string, string> = { "chuyen-doi": "var(--ch-a,#8b6cff)", "lich-su": "var(--ch-b,#f4a259)" };

/** Màu chấm của kênh khác. */
const OTHER_CHANNEL_DOT = "var(--ch-c,#7d8aa5)";

/** Thuộc tính thẻ một bộ truyện. */
interface ShelfCardProps {
  /** Bộ truyện. */
  card: SeriesCard;
  /** Chương của bộ, đã xếp gấp trước. */
  rows: StoryRow[];
  /** Số liệu YouTube từ snapshot, null khi chưa có số. */
  insight: SeriesInsight | null;
}

/**
 * Bìa dọc 3:4 cắt từ thumbnail 16:9 của video mới nhất; chưa có thì bìa chữ.
 * @param props - bộ truyện
 * @returns khung bìa
 */
function Cover(props: { card: SeriesCard }) {
  const { card } = props;
  const src = coverUrlOf(card);

  return (
    <div className="relative grid aspect-[3/4] w-[132px] shrink-0 place-items-center overflow-hidden rounded-[var(--r-cover,6px)] bg-[var(--panel-2,#181c26)] text-muted">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- thumbnail GitHub Release qua redirect
        <img src={src} alt="" width={COVER_WIDTH} height={COVER_HEIGHT} loading="lazy" decoding="async" className="size-full object-cover" />
      ) : (
        <BookOpen size={COVER_ICON_SIZE} aria-hidden="true" />
      )}
      <span className="absolute inset-x-0 bottom-0 bg-black/55 px-2 py-1 text-[13.5px] font-semibold text-white">{card.total} chương</span>
    </div>
  );
}

/**
 * Chữ khi bộ không còn việc kế tiếp.
 * @param total - tổng số chương
 * @returns câu hiển thị
 */
function idleTextOf(total: number): string {
  return total === 0 ? "Chưa có chương nào" : `Đã đủ ${total} chương`;
}

/**
 * Khối việc kế tiếp; viền vàng khi cần bạn.
 * @param props - các chương của bộ
 * @returns khối việc
 */
function NextTask(props: { rows: StoryRow[]; total: number; seriesId: number }) {
  const task = nextTaskOf(props.rows);
  const borderClass = task?.isMine ? "border-[var(--warn,#fbbf24)]" : "border-[var(--line,#232835)]";
  const text = task?.text ?? idleTextOf(props.total);
  const action = task?.action ?? (props.total === 0 ? { label: "Lên dàn ý", href: `/series/${props.seriesId}` } : null);

  return (
    <div className={`flex items-center justify-between gap-3 rounded-[var(--r-box,12px)] border ${borderClass} bg-[var(--panel-2,#181c26)] px-3 py-2 text-[14px]`}>
      <span className="min-w-0 truncate">{text}</span>
      {action && <Link href={action.href} className={`${PRIMARY_BUTTON_CLASS} !min-h-9 shrink-0`}>{action.label}</Link>}
    </div>
  );
}

/**
 * Thẻ một bộ truyện trên Kệ: bìa, tên, kênh, tiến độ, việc kế tiếp.
 * @param props - bộ truyện và chương
 * @returns thẻ
 */
export function ShelfCard(props: ShelfCardProps) {
  const { card, rows, insight } = props;
  const dot = CHANNEL_DOT[card.channel] ?? OTHER_CHANNEL_DOT;

  return (
    <article className="flex gap-4 rounded-[var(--r-card,16px)] border border-[var(--line,#232835)] bg-[var(--panel,#12151c)] p-4">
      <Link href={`/series/${card.id}`} aria-label={card.title} className="shrink-0"><Cover card={card} /></Link>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <Link href={`/series/${card.id}`} className="line-clamp-2 text-[15px] font-bold hover:underline">{card.title}</Link>
        <p className="flex items-center gap-2 text-[13.5px] text-muted"><span className="size-2 rounded-full" style={{ background: dot }} />{channelName(card.channel)} · {card.genre}</p>
        {card.autopilot && <span className="inline-flex w-fit items-center gap-1 rounded-full bg-[var(--ok,#34d399)]/15 px-2.5 py-1 text-[13.5px] font-semibold text-[var(--ok,#34d399)]"><Radio size={CHIP_ICON_SIZE} aria-hidden="true" />Tự viết {card.chaptersPerDay}/ngày</span>}
        {rows.length > 0 && <ProgressBar progress={progressOf(rows)} total={rows.length} />}
        <NextTask rows={rows} total={card.total} seriesId={card.id} />
        {insight?.views != null && <p className="text-[13.5px] text-muted"><span className="font-semibold text-foreground tabular-nums">{WORD_COUNT_FORMAT.format(insight.views)}</span> lượt xem 28 ngày</p>}
        <SeriesPauseControl seriesId={card.id} autopilot={card.autopilot} />
      </div>
    </article>
  );
}
