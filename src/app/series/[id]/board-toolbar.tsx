import { Columns3, Search, Table2 } from "lucide-react";
import Link from "next/link";
import { boardHref, type BoardQuery } from "./board-query";
import { BoardParam } from "./enums/BoardParam.enum";
import { BoardView } from "./enums/BoardView.enum";

/** Số ký tự tối đa ô tìm. */
const MAX_SEARCH_LENGTH = 80;

/** Cỡ biểu tượng thanh công cụ. */
const ICON_SIZE = 16;

/** Thuộc tính thanh công cụ chương. */
interface BoardToolbarProps {
  /** Bộ truyện. */
  seriesId: number;
  /** Bộ lọc hiện tại. */
  query: BoardQuery;
  /** Số chương cần chủ kênh làm, hiện cạnh nút lọc. */
  mineCount: number;
}

/**
 * Lớp của nút chuyển kiểu xem.
 * @param isSelected - đang chọn
 * @returns chuỗi lớp
 */
function viewClass(isSelected: boolean): string {
  const tone = isSelected ? "bg-[var(--sel,rgba(124,92,255,.18))] text-foreground" : "text-muted";

  return `inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-[15px] font-semibold ${tone}`;
}

/**
 * Thanh công cụ: Chỉ việc cần tôi, đổi Kanban/Bảng, ô tìm chương.
 * @param props - bộ truyện, bộ lọc, số chương cần xem
 * @returns thanh công cụ
 */
export function BoardToolbar(props: BoardToolbarProps) {
  const { seriesId, query, mineCount } = props;
  const mineClass = query.onlyMine ? "border-[var(--accent,#7c5cff)] bg-[var(--sel,rgba(124,92,255,.18))]" : "border-[var(--line,#232835)] text-muted";

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Link href={boardHref(seriesId, query, { onlyMine: !query.onlyMine })} aria-pressed={query.onlyMine} className={`inline-flex min-h-10 items-center gap-2 rounded-[var(--r-btn,10px)] border px-4 text-[15px] font-semibold ${mineClass}`}>
        Chỉ việc cần tôi <span className="tabular-nums text-muted">{mineCount}</span>
      </Link>
      <nav aria-label="Kiểu xem chương" className="flex gap-1 rounded-[var(--r-box,12px)] border border-[var(--line,#232835)] p-1">
        <Link href={boardHref(seriesId, query, { view: BoardView.Kanban })} aria-current={query.view === BoardView.Kanban ? "page" : undefined} className={viewClass(query.view === BoardView.Kanban)}><Columns3 size={ICON_SIZE} aria-hidden="true" />Kanban</Link>
        <Link href={boardHref(seriesId, query, { view: BoardView.Table })} aria-current={query.view === BoardView.Table ? "page" : undefined} className={viewClass(query.view === BoardView.Table)}><Table2 size={ICON_SIZE} aria-hidden="true" />Bảng</Link>
      </nav>
      <form action={`/series/${seriesId}`} className="relative ml-auto w-full max-w-sm">
        {query.view === BoardView.Table && <input type="hidden" name={BoardParam.View} value={query.view} />}
        {query.onlyMine && <input type="hidden" name={BoardParam.Mine} value="1" />}
        <Search size={ICON_SIZE} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
        <input type="search" name={BoardParam.Search} defaultValue={query.search} maxLength={MAX_SEARCH_LENGTH} placeholder="Tìm theo tên chương…" aria-label="Tìm theo tên chương" className="min-h-10 w-full rounded-xl border border-[var(--line,#232835)] bg-[var(--panel,#12151c)] pr-3 pl-9 text-[15px] text-foreground placeholder:text-muted" />
      </form>
    </div>
  );
}
