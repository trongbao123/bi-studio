"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import type { CSSProperties, MouseEvent } from "react";
import { CHAPTER_ACT_COLORS } from "@/lib/story/constants/chapter-page.constant";
import { BookPageTurn } from "@/lib/story/enums/BookPageTurn.enum";
import { actPageSegments, alignBookIndex, bookCaption, segmentFill, segmentPageAt } from "@/lib/story/chapter-book";
import type { BookPaging } from "./use-book-paging";
import { PERCENT_FULL } from "./chapter-format";

/** Đầu vào điều khiển của trình đọc. */
interface ReaderControlsProps {
  /** Các hồi có đoạn văn trong sách; rỗng thì ẩn hàng nhảy tới hồi. */
  acts: number[];
  /** Số trang và trang đầu hồi. */
  paging: BookPaging;
  /** Chỉ số trang đầu đang hiện. */
  index: number;
  /** Số trang hiện cùng lúc. */
  perView: number;
  /** Nhãn hồi theo số hồi. */
  names: Record<number, string>;
  /** Lật một trang. */
  onTurn: (direction: BookPageTurn) => void;
  /** Nhảy thẳng tới một trang. */
  onJump: (page: number) => void;
}

function segmentStateClass(fill: number): string {
  if (fill <= 0) {
    return "unread";
  }

  return fill >= 1 ? "read" : "";
}

/**
 * Thanh tiến độ 5 đoạn theo hồi, chú thích vị trí, nút trang trước/sau và nút nhảy tới Hồi 1–5.
 * @param props - Số trang, trang hiện tại, nhãn hồi và hai hàm điều khiển.
 * @returns Vùng điều khiển dưới quyển sách.
 */
export function ReaderControls({ acts, paging, index, perView, names, onTurn, onJump }: ReaderControlsProps) {
  const segments = actPageSegments(paging.actPages, paging.pages);
  const visibleEnd = Math.min(paging.pages, index + perView);
  const lastIndex = alignBookIndex(paging.pages, paging.pages, perView);
  const currentAct = [...segments].reverse().find((segment) => index >= segment.from)?.act ?? 0;
  const where = currentAct > 0 ? `Hồi ${currentAct} · ${names[currentAct] ?? ""}` : "Trang đầu";
  const hereLeft = paging.pages > 0 ? `${(index / paging.pages) * PERCENT_FULL}%` : "0%";

  const onSegmentClick = (event: MouseEvent<HTMLButtonElement>, from: number, to: number, act: number) => {
    const box = event.currentTarget.getBoundingClientRect();
    const fraction = box.width > 0 ? (event.clientX - box.left) / box.width : 0;
    onJump(segmentPageAt({ act, from, to }, fraction));
  };

  return (
    <>
      <div className="ch-reader">
        <button type="button" className="ch-btn icon big" aria-label="Trang trước" disabled={index <= 0} onClick={() => onTurn(BookPageTurn.Previous)}><ChevronLeft aria-hidden="true" /></button>
        <div className="ch-prog">
          <div className="ch-segs" role="group" aria-label="Tiến độ đọc theo hồi">
            {segments.map((segment) => {
              const fill = segmentFill(segment, visibleEnd);
              const pagesInAct = segment.to - segment.from;
              const style = { "--c": CHAPTER_ACT_COLORS[segment.act], flex: `${pagesInAct} 1 0` } as CSSProperties;

              return (
                <button
                  key={`segment-${segment.act}`} type="button" className={`ch-seg5 ${segmentStateClass(fill)}`} style={style}
                  aria-label={`Hồi ${segment.act}, ${names[segment.act] ?? ""}, ${pagesInAct} trang`}
                  onClick={(event) => onSegmentClick(event, segment.from, segment.to, segment.act)}
                >
                  <i className="fill" style={{ width: `${fill * PERCENT_FULL}%` }} /><span>Hồi {segment.act}</span>
                </button>
              );
            })}
            {segments.length > 0 && <i className="ch-here" style={{ left: hereLeft }} />}
          </div>
          <div className="ch-cap"><b>{bookCaption({ index, pages: paging.pages, perView })}</b><span>{where}</span></div>
        </div>
        <button type="button" className="ch-btn icon big" aria-label="Trang sau" disabled={index >= lastIndex} onClick={() => onTurn(BookPageTurn.Next)}><ChevronRight aria-hidden="true" /></button>
      </div>
      {acts.length > 0 && (
        <div className="ch-jumps" role="group" aria-label="Nhảy tới hồi">
          <span className="t3" style={{ marginRight: 4 }}>Nhảy tới</span>
          {acts.map((act) => <button key={`jump-${act}`} type="button" onClick={() => { const page = paging.actPages[act]; if (page !== undefined) { onJump(page); } }}>Hồi {act}</button>)}
        </div>
      )}
    </>
  );
}
