import Link from "next/link";
import { CHAPTER_ACT_STATE_ARIA, CHAPTER_ACT_STATE_LABELS, CHAPTER_STATUS_ARIA } from "@/lib/story/constants/chapter-page.constant";
import { ChapterStatus } from "@/lib/story/enums/ChapterStatus.enum";
import type { ChapterListRow, ChapterListSummary } from "@/lib/story/chapter-list";
import { ActJumpButton } from "./act-jump-button";
import { ChapterChip } from "./chapter-chip";
import { ScrollToCurrent } from "./scroll-to-current";
import { actStateClass, formatWords, wordPercent } from "./chapter-format";
import type { ActView } from "./chapter-view";

/** Chip của chương đang mở: nhãn trạng thái trang và số từ hiện tại. */
export interface CurrentChapterChip {
  /** Nhãn trạng thái. */
  label: string;
  /** Tông màu. */
  tone: string;
  /** Số từ hiện tại của chương. */
  words: number;
}

/** Đầu vào cột chương bên trái. */
interface ChapterSidebarProps {
  /** Các chương của truyện, đã xếp theo số chương. */
  rows: ChapterListRow[];
  /** Mã chương đang mở. */
  currentId: number;
  /** Số chương theo trạng thái. */
  summary: ChapterListSummary;
  /** Năm hồi của chương hiện tại, null khi truyện không có hồi. */
  acts: ActView[] | null;
  /** Chip và số từ của chương hiện tại. */
  current: CurrentChapterChip;
}

/**
 * Tông chấm trạng thái của một chương ở danh sách.
 * @param status - Trạng thái duyệt.
 * @returns Lớp tông của chấm.
 */
function dotTone(status: ChapterListRow["status"]): string {
  if (status === ChapterStatus.Approved) {
    return "ok";
  }

  return status === ChapterStatus.Draft ? "warn" : "";
}

/**
 * Cây 5 hồi dưới chương hiện tại: chấm trạng thái, tỷ lệ, số từ đã viết và thanh tiến độ.
 * @param props - Năm hồi.
 * @returns Danh sách nút nhảy tới từng hồi.
 */
function ActTree({ acts }: { acts: ActView[] }) {
  return (
    <div className="ch-tree">
      {acts.map((entry) => {
        const percent = wordPercent(entry.written, entry.target);
        const stateClass = actStateClass(entry.state);
        const title = `${CHAPTER_ACT_STATE_LABELS[entry.state]}: ${formatWords(entry.written)} / ${formatWords(entry.target)} từ`;

        return (
          <ActJumpButton key={`tree-act-${entry.act}`} act={entry.act} className="ch-act-row" title={title} label={`Hồi ${entry.act}, ${CHAPTER_ACT_STATE_ARIA[entry.state]}`}>
            <span className={`ch-dot ${stateClass}`} />
            <span className="t2" style={{ fontWeight: 600, whiteSpace: "nowrap" }}>Hồi {entry.act} <span className="t3" style={{ fontWeight: 400 }}>{entry.share}%</span></span>
            <span className="t2 num">{entry.written > 0 ? formatWords(entry.written) : <span className="t3">chưa viết</span>}</span>
            <span className={`ch-wbar ${stateClass}`}><i style={{ width: `${percent}%` }} /></span>
          </ActJumpButton>
        );
      })}
    </div>
  );
}

/**
 * Cột trái: danh sách chương của truyện (số, tiêu đề cắt, số từ, trạng thái) và cây 5 hồi dưới chương hiện tại.
 * @param props - Các chương, chương hiện tại, tóm tắt, năm hồi và chip hiện tại.
 * @returns Nội dung cột trái.
 */
export function ChapterSidebar({ rows, currentId, summary, acts, current }: ChapterSidebarProps) {
  return (
    <>
      <div className="ch-lhead">
        <h2 className="t1">Chương</h2>
        <span className="t3">{summary.approved} / {summary.total} đã duyệt</span>
      </div>
      <ScrollToCurrent />
      <div className="ch-pad">
        <p className="t3" style={{ margin: "0 0 var(--ch-s2)" }}>{summary.approved} đã duyệt · {summary.pending} chờ duyệt · {summary.outline} dàn ý</p>
        {rows.map((row) => {
          const isCurrent = row.id === currentId;
          const words = isCurrent ? current.words : row.words;

          return (
            <div key={`chapter-row-${row.id}`}>
              <Link href={`/chapters/${row.id}`} className={`ch-chap ${isCurrent ? "cur" : ""}`} aria-current={isCurrent ? "page" : undefined}>
                <span className="n t2">{row.number}</span>
                <span style={{ minWidth: 0 }}>
                  <span className="tt t2" title={row.title}>{row.title}</span>
                  <span className="t3">{words > 0 ? `${formatWords(words)} từ` : "chưa viết"}</span>
                </span>
                {isCurrent ? <ChapterChip tone={current.tone} label={current.label} /> : <span className={`ch-dotchip ${dotTone(row.status)}`} role="img" aria-label={CHAPTER_STATUS_ARIA[row.status]} />}
              </Link>
              {isCurrent && acts && <ActTree acts={acts} />}
            </div>
          );
        })}
      </div>
    </>
  );
}
