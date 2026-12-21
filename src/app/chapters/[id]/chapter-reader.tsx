"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useMemo, useState, type CSSProperties } from "react";
import type { BookPaper } from "@/lib/story/enums/BookPaper.enum";
import { BookPageTurn } from "@/lib/story/enums/BookPageTurn.enum";
import { alignBookIndex, runningHead } from "@/lib/story/chapter-book";
import type { OutlineFact, ParagraphActStart } from "@/lib/story/chapter-acts";
import { splitParagraphs } from "@/lib/story/paragraphs";
import { BookText } from "./book-text";
import { useChapterNav } from "./chapter-nav";
import { ReaderControls } from "./reader-controls";
import { useBookPaging } from "./use-book-paging";
import { usePageTurn } from "./use-page-turn";

/** Đầu vào trình đọc sách. */
export interface ChapterReaderProps {
  /** Toàn văn chương; tách đoạn cùng cách `splitParagraphs` với ranh giới hồi tính ở server. */
  content: string;
  /** Tiêu đề chương. */
  title: string;
  /** Tên truyện. */
  seriesTitle: string;
  /** Số chương. */
  chapterNumber: number;
  /** Lời hứa của chương, null khi dàn ý không có. */
  promise: string | null;
  /** Các dòng "Nhãn: giá trị" của dàn ý, không gồm Lời hứa. */
  facts: OutlineFact[];
  /** Đoạn mở đầu từng hồi, rỗng khi truyện không có hồi. */
  actStarts: ParagraphActStart[];
  /** Nhãn ngắn của năm hồi. */
  actNames: string[];
  /** Màu giấy. */
  paper: BookPaper;
  /** AI đang viết: hiện con trỏ nhấp nháy và mở ở trang cuối. */
  writing?: boolean;
  /** Lượt viết dừng giữa chừng: ghi chú cuối sách và mở ở trang cuối. */
  stopped?: boolean;
  /** Đổi giá trị này khi khung sách đổi kích thước do bố cục (vd bật chế độ tập trung) để phân trang lại. */
  layoutKey?: string;
}

/**
 * Bảng số hồi → nhãn từ danh sách nhãn năm hồi.
 * @param names - Nhãn năm hồi.
 * @returns Bảng tra theo số hồi.
 */
function namesByAct(names: string[]): Record<number, string> {
  const entries = names.map((name, position) => [position + 1, name]);

  return Object.fromEntries(entries);
}

/**
 * Quyển sách đọc chương: hai trang mở (một trang khi hẹp), phân trang theo chiều cao pixel cố định, lật trang quanh gáy.
 * @param props - Toàn văn, tiêu đề, ranh giới hồi, màu giấy và trạng thái viết.
 * @returns Vùng đọc gồm sách, thanh tiến độ theo hồi và nút nhảy hồi.
 */
export function ChapterReader({ content, title, seriesTitle, chapterNumber, promise, facts, actStarts, actNames, paper, writing = false, stopped = false, layoutKey = "" }: ChapterReaderProps) {
  const nav = useChapterNav();
  const paragraphs = useMemo(() => splitParagraphs(content), [content]);
  const startAtEnd = writing || stopped;
  const book = useBookPaging({ contentKey: `${paragraphs.length}:${content.length}:${facts.length}`, startAtEnd, layoutKey });
  const { bookRef, colsRef, layout, paging, index } = book;
  const [handledJump, setHandledJump] = useState(0);
  const perView = layout?.perView ?? 2;
  const names = useMemo(() => namesByAct(actNames), [actNames]);
  const headOf = useCallback((page: number, left: boolean) => runningHead({ page, leftOfSpread: left, perView, actPages: paging.actPages, actNames: names, seriesTitle }), [names, paging.actPages, perView, seriesTitle]);
  const turn = usePageTurn({ book, perView, headOf });

  const pendingJump = nav.jump;
  const jumpPage = pendingJump ? paging.actPages[pendingJump.act] : undefined;
  const jumpIsNew = pendingJump !== null && layout !== null && handledJump !== pendingJump.nonce;
  if (pendingJump && jumpIsNew) {
    setHandledJump(pendingJump.nonce);
    if (jumpPage !== undefined) {
      turn.jumpTo(jumpPage);
    }
  }

  const lastIndex = alignBookIndex(paging.pages, paging.pages, perView);
  const pageNumber = (page: number) => (page === 0 || page >= paging.pages ? "" : String(page + 1));
  const spreadStyle = layout ? ({ "--padx": `${layout.padX}px` } as CSSProperties) : undefined;
  const viewport = layout ? { left: layout.padX, top: layout.padTop, width: layout.viewWidth, height: layout.viewHeight } : { left: 0, top: 0, width: 0, height: 0 };
  const colsStyle = layout
    ? ({ columnWidth: layout.pageWidth, columnGap: layout.gap, width: layout.viewWidth, height: layout.viewHeight, "--fs": `${layout.fontSize}px`, transform: `translateX(${-index * layout.stride}px)` } as CSSProperties)
    : undefined;

  return (
    <div className="ch-desk">
      <div ref={bookRef} className={`ch-book ${perView === 1 ? "single" : ""}`} data-paper={paper} style={spreadStyle} onPointerDown={turn.onPointerDown} onPointerUp={turn.onPointerUp}>
        <div className="ch-pg"><div className="rh">{headOf(index, true)}</div><div className="pn">{pageNumber(index)}</div></div>
        {perView === 2 && <div className="ch-pg"><div className="rh">{headOf(index + 1, false)}</div><div className="pn">{pageNumber(index + 1)}</div></div>}
        <div className="ch-vp" style={viewport}>
          <div ref={colsRef} className={`ch-cols ${turn.fading ? "ch-fadein" : ""}`} style={colsStyle}>
            <BookText
              paragraphs={paragraphs} title={title} seriesTitle={seriesTitle} chapterNumber={chapterNumber} promise={promise} facts={facts}
              actStarts={actStarts} names={names} writing={writing} stopped={stopped}
            />
          </div>
        </div>
        <button type="button" className="ch-edge prev" aria-label="Trang trước" disabled={index <= 0} onClick={() => turn.playTurn(BookPageTurn.Previous)}><ChevronLeft aria-hidden="true" /></button>
        <button type="button" className="ch-edge next" aria-label="Trang sau" disabled={index >= lastIndex} onClick={() => turn.playTurn(BookPageTurn.Next)}><ChevronRight aria-hidden="true" /></button>
      </div>
      <ReaderControls paging={paging} index={index} perView={perView} names={names} onTurn={turn.playTurn} onJump={turn.jumpTo} />
    </div>
  );
}
