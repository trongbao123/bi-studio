import { ArrowRight, BookOpen } from "lucide-react";
import Link from "next/link";
import { SeriesPauseControl } from "@/components/series-pause-control";
import { channelName } from "@/lib/channel-filter";
import type { StoryRow } from "@/lib/story-flow/board";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import type { SeriesCard } from "@/lib/studio";
import { WORD_COUNT_FORMAT } from "./constants/stories.constant";
import { ProgressBucket } from "./enums/ProgressBucket.enum";
import { coverUrlOf, nextTaskOf, progressOf, type SeriesInsight } from "./shelf-view";
import { ProgressBar } from "./progress-bar";
import { PRIMARY_BUTTON_CLASS } from "./story-style";
import "./stories.css";

/** Chiều rộng bìa (px). */
const COVER_WIDTH = 128;

/** Chiều cao bìa (px), tỉ lệ 2:3. */
const COVER_HEIGHT = 192;

/** Cỡ biểu tượng bìa trống. */
const COVER_ICON_SIZE = 28;

/** Cỡ mũi tên trên nút chính. */
const ARROW_SIZE = 16;

/** Số từ đầu của tên bộ làm chữ trên bìa khi chưa có ảnh. */
const POSTER_WORDS = 2;

/** Chữ khi chưa có số lượt xem. */
const NO_VIEWS_TEXT = "—";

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
 * Bìa dọc 2:3 cắt từ thumbnail của video mới nhất; chưa có thì bìa chữ tên bộ.
 * @param props - bộ truyện
 * @returns bìa
 */
function Poster({ card }: { card: SeriesCard }) {
  const src = coverUrlOf(card);
  const posterText = card.title.split(" ").slice(0, POSTER_WORDS).join(" ");

  return (
    <div className="st-poster">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- thumbnail GitHub Release qua redirect
        <img src={src} alt="" width={COVER_WIDTH} height={COVER_HEIGHT} loading="lazy" decoding="async" />
      ) : (
        <span className="st-poster-text"><BookOpen size={COVER_ICON_SIZE} aria-hidden="true" /> {posterText}</span>
      )}
      <span className="st-poster-count">{`${card.total} chương`}</span>
    </div>
  );
}

/**
 * Chữ khi bộ không còn việc kế tiếp.
 * @param total - tổng số chương
 * @returns câu hiển thị
 */
function idleTextOf(total: number): string {
  if (total === 0) {
    return "Chưa có chương nào";
  }

  return `Đã đủ ${total} chương`;
}

/**
 * Hàng "Việc kế tiếp": lý do ở trái, đúng một nút chính ở phải.
 * @param props - các chương của bộ
 * @returns hàng việc
 */
function NextTask(props: { rows: StoryRow[]; total: number; seriesId: number }) {
  const task = nextTaskOf(props.rows);
  const text = task?.text ?? idleTextOf(props.total);
  const action = task?.action ?? (props.total === 0 ? { label: "Lên dàn ý", href: `/series/${props.seriesId}` } : null);
  const isUrgent = props.rows.some((row) => row.flow.urgency === Urgency.Urgent);

  return (
    <div className="st-next" data-mine={task?.isMine ?? false} data-urgent={isUrgent}>
      <div className="st-next-tx">
        <span className="st-k">Việc kế tiếp</span>
        <b>{text}</b>
      </div>
      {action && <Link href={action.href} className={`${PRIMARY_BUTTON_CLASS} shrink-0 gap-2`}>{action.label}<ArrowRight size={ARROW_SIZE} aria-hidden="true" /></Link>}
    </div>
  );
}

/**
 * Ba số liệu thẳng cột: số chương, đã đăng, lượt xem 28 ngày.
 * @param props - bộ truyện, tiến độ và số liệu YouTube
 * @returns hàng số liệu
 */
function ShelfFacts({ card, progress, insight }: { card: SeriesCard; progress: Record<ProgressBucket, number>; insight: SeriesInsight | null }) {
  const views = insight?.views == null ? NO_VIEWS_TEXT : WORD_COUNT_FORMAT.format(insight.views);

  return (
    <div className="st-facts">
      <div className="st-fact"><div className="st-k">Chương</div><div className="st-v">{card.total}</div></div>
      <div className="st-fact"><div className="st-k">Đã đăng</div><div className="st-v">{progress[ProgressBucket.Published]}</div></div>
      <div className="st-fact"><div className="st-k">Lượt xem 28 ngày</div><div className="st-v">{views}</div></div>
    </div>
  );
}

/**
 * Thẻ một bộ truyện trên Kệ: poster, tên, ba số liệu thẳng cột, tỷ lệ chương, việc kế tiếp, công tắc Tự viết.
 * @param props - bộ truyện, chương và số liệu
 * @returns thẻ
 */
export function ShelfCard(props: ShelfCardProps) {
  const { card, rows, insight } = props;
  const progress = progressOf(rows);
  const autoWriteText = `Tự viết ${card.chaptersPerDay} chương mỗi ngày`;

  return (
    <article className="st-book">
      <Link href={`/series/${card.id}`} aria-label={card.title} className="st-poster-link"><Poster card={card} /></Link>
      <div className="st-info">
        <div>
          <h2 className="st-name"><Link href={`/series/${card.id}`}>{card.title}</Link></h2>
          <p className="st-sub">{channelName(card.channel)} · {card.genre}</p>
        </div>
        <ShelfFacts card={card} progress={progress} insight={insight} />
        {rows.length > 0 && <ProgressBar progress={progress} total={rows.length} />}
      </div>
      <div className="st-bottom">
        <NextTask rows={rows} total={card.total} seriesId={card.id} />
        <div className="st-bfoot">
          <span className="st-sw" data-on={card.autopilot}><span className="st-tr" aria-hidden="true" />{autoWriteText}<span className="sr-only">{card.autopilot ? " (đang bật)" : " (đang tắt)"}</span></span>
          <SeriesPauseControl seriesId={card.id} autopilot={card.autopilot} />
        </div>
      </div>
    </article>
  );
}
