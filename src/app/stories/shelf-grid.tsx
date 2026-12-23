import { BookOpen, Plus } from "lucide-react";
import Link from "next/link";
import type { StoryRow } from "@/lib/story-flow/board";
import type { SeriesCard } from "@/lib/studio";
import { NEW_SERIES_HREF } from "./constants/stories.constant";
import { ShelfCard } from "./shelf-card";
import type { SeriesInsight } from "./shelf-view";
import { PRIMARY_BUTTON_CLASS } from "./story-style";
import "./stories.css";

/** Cỡ biểu tượng trạng thái rỗng. */
const EMPTY_ICON_SIZE = 24;

/** Cỡ dấu cộng ở ô thêm bộ truyện. */
const ADD_ICON_SIZE = 22;

/** Thuộc tính kệ truyện. */
interface ShelfGridProps {
  /** Các bộ truyện đang hiện. */
  cards: SeriesCard[];
  /** Chương theo bộ. */
  rowsBySeries: Map<number, StoryRow[]>;
  /** Số liệu YouTube theo bộ. */
  insights: Map<number, SeriesInsight>;
}

/**
 * Ô cuối lưới: dẫn tới trang tạo bộ truyện mới.
 * @returns ô thêm bộ truyện
 */
function AddSeriesCell() {
  return (
    <Link href={NEW_SERIES_HREF} className="st-add">
      <span className="st-add-in">
        <span className="st-add-ic" aria-hidden="true"><Plus size={ADD_ICON_SIZE} /></span>
        <b>Thêm một bộ truyện</b>
        <span>Máy lên dàn ý, viết từng chương, bạn chỉ duyệt.</span>
      </span>
    </Link>
  );
}

/**
 * Kệ truyện: lưới thẻ bộ truyện giãn theo bề rộng màn, ô thêm bộ ở cuối.
 * @param props - bộ truyện, chương và số liệu theo bộ
 * @returns lưới hoặc trạng thái rỗng
 */
export function ShelfGrid(props: ShelfGridProps) {
  if (props.cards.length === 0) {
    return (
      <div className="rounded-[var(--ui-r-card)] border border-[var(--ui-line)] bg-[var(--ui-panel)] px-5 py-16 text-center">
        <BookOpen size={EMPTY_ICON_SIZE} className="mx-auto mb-3 text-muted" aria-hidden="true" />
        <h2 className="text-[17px] font-bold">Chưa có bộ truyện nào</h2>
        <Link href={NEW_SERIES_HREF} className={`${PRIMARY_BUTTON_CLASS} mt-4`}>Tạo truyện đầu tiên</Link>
      </div>
    );
  }

  return (
    <ul className="st-shelf">
      {props.cards.map((card) => <li key={card.id}><ShelfCard card={card} rows={props.rowsBySeries.get(card.id) ?? []} insight={props.insights.get(card.id) ?? null} /></li>)}
      <li><AddSeriesCell /></li>
    </ul>
  );
}
