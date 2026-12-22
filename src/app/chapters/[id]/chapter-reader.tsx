"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useMemo, useState, type CSSProperties } from "react";
import type { BookPaper } from "@/lib/story/enums/BookPaper.enum";
import { BookPageTurn } from "@/lib/story/enums/BookPageTurn.enum";
import { BOOK_CHUNK_WORDS } from "@/lib/story/constants/chapter-page.constant";
import { alignBookIndex, chunkParagraphs, pendingJumpPage, runningHead } from "@/lib/story/chapter-book";
import { frameRole, spareChunks, spreadChunks } from "@/lib/story/book-flip";
import { BookFrameRole } from "@/lib/story/enums/BookFrameRole.enum";
import { BOOK_CHUNK_ATTRIBUTE } from "@/lib/story/constants/chapter-page.constant";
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
 * Số từ của một đoạn văn.
 * @param text - Đoạn văn.
 * @returns Số từ, 0 khi rỗng.
 */
function countWords(text: string): number {
  const trimmed = text.trim();

  const count = trimmed === "" ? 0 : trimmed.split(/\s+/u).length;

  return count;
}

/**
 * Tổng số từ các đoạn trong khoảng [from, to).
 * @param counts - Số từ từng đoạn.
 * @param from - Đoạn đầu (gồm).
 * @param to - Đoạn cuối (không gồm).
 * @returns Tổng số từ.
 */
function sumRange(counts: readonly number[], from: number, to: number): number {
  const slice = counts.slice(from, to);

  return slice.reduce((sum, count) => sum + count, 0);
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
  const wordCounts = useMemo(() => paragraphs.map(countWords), [paragraphs]);
  const chunks = useMemo(() => chunkParagraphs(wordCounts, BOOK_CHUNK_WORDS), [wordCounts]);
  const chunkWeights = useMemo(() => chunks.map((chunk) => 1 + sumRange(wordCounts, chunk.from, chunk.to)), [chunks, wordCounts]);
  const startAtEnd = writing || stopped;
  const book = useBookPaging({ chunkWeights, contentKey: `${paragraphs.length}:${content.length}:${facts.length}`, startAtEnd, layoutKey });
  const { bookRef, vpRef, measureRef, layout, paging, index, location } = book;
  const [handledJump, setHandledJump] = useState(0);
  const perView = layout?.perView ?? 2;
  const names = useMemo(() => namesByAct(actNames), [actNames]);
  const headOf = useCallback((page: number, left: boolean) => runningHead({ page, leftOfSpread: left, perView, actPages: paging.actPages, actNames: names, seriesTitle }), [names, paging.actPages, perView, seriesTitle]);
  const turn = usePageTurn({ book, perView, headOf });
  const pending = nav.jump !== null && nav.jump.nonce !== handledJump ? nav.jump : null;
  const jump = pendingJumpPage({ jump: pending, actPages: paging.actPages, complete: paging.complete });

  const jumpReady = pending !== null && layout !== null && jump.settled;
  if (pending && jumpReady) {
    setHandledJump(pending.nonce);
    if (jump.page !== null) {
      turn.jumpTo(jump.page);
    }
  }

  const lastIndex = alignBookIndex(paging.pages, paging.pages, perView);
  const actNumbers = actStarts.map((start) => start.act);
  const actsInBook = [...new Set(actNumbers)];
  const frontStyle = layout ? ({ columnWidth: layout.pageWidth, columnGap: layout.gap, width: layout.viewWidth, height: layout.viewHeight, "--fs": `${layout.fontSize}px` } as CSSProperties) : undefined;
  const measuringRange = book.measuring === null ? null : chunks[book.measuring];
  const pageNumber = (page: number) => (page === 0 || page >= paging.pages ? "" : String(page + 1));
  const spreadStyle = layout ? ({ "--padx": `${layout.padX}px` } as CSSProperties) : undefined;
  const viewport = layout ? { left: layout.padX, top: layout.padTop, width: layout.viewWidth, height: layout.viewHeight } : { left: 0, top: 0, width: 0, height: 0 };
  const spreadInput = { starts: book.chunkStarts, total: paging.pages, index, perView, measured: book.chunkMeasured };
  const shown = spreadChunks(spreadInput);
  const frameChunks = [...new Set([...spareChunks(spreadInput), ...shown])].sort((left, right) => left - right);
  const peek = (chunk: number) => (frameRole(chunk, shown) === BookFrameRole.Tail ? { "aria-hidden": true, inert: true } : {});
  const frameStyle = (chunk: number): CSSProperties | undefined => {
    if (!layout) {
      return undefined;
    }

    const base = { columnWidth: layout.pageWidth, columnGap: layout.gap, width: layout.viewWidth, height: layout.viewHeight, "--fs": `${layout.fontSize}px` };
    const role = frameRole(chunk, shown);
    const tail = { ...base, left: layout.stride, clipPath: `inset(0 ${layout.viewWidth - layout.pageWidth}px 0 0)` };
    const styles: Record<BookFrameRole, CSSProperties> = {
      [BookFrameRole.Primary]: { ...base, transform: `translateX(${-location.local * layout.stride}px)` } as CSSProperties,
      [BookFrameRole.Tail]: tail as CSSProperties,
      [BookFrameRole.Spare]: base as CSSProperties,
    };

    return styles[role];
  };

  return (
    <div className="ch-desk">
      <div ref={bookRef} className={`ch-book ${perView === 1 ? "single" : ""}`} data-paper={paper} style={spreadStyle} onPointerDown={turn.onPointerDown} onPointerUp={turn.onPointerUp}>
        <div className="ch-pg"><div className="rh">{headOf(index, true)}</div><div className="pn">{pageNumber(index)}</div></div>
        {perView === 2 && <div className="ch-pg"><div className="rh">{headOf(index + 1, false)}</div><div className="pn">{pageNumber(index + 1)}</div></div>}
        <div ref={vpRef} className={`ch-vp ${turn.fading ? "ch-fadein" : ""}`} style={viewport} onAnimationEnd={turn.endFade}>
          {frameChunks.map((chunk) => (
            <div key={chunk} {...{ [BOOK_CHUNK_ATTRIBUTE]: chunk }} className={`ch-cols ${frameRole(chunk, shown) === BookFrameRole.Spare ? "ch-spare" : ""}`} style={frameStyle(chunk)} {...peek(chunk)}>
              <BookText
                paragraphs={paragraphs} range={chunks[chunk]} withFront={chunk === 0} title={title} seriesTitle={seriesTitle} chapterNumber={chapterNumber} promise={promise} facts={facts}
                actStarts={actStarts} names={names} writing={writing} stopped={stopped}
              />
            </div>
          ))}
          <div ref={measureRef} className="ch-cols ch-measure" aria-hidden="true" style={frontStyle}>
            {measuringRange && (
              <BookText
                paragraphs={paragraphs} range={measuringRange} withFront={book.measuring === 0} title={title} seriesTitle={seriesTitle} chapterNumber={chapterNumber}
                promise={promise} facts={facts} actStarts={actStarts} names={names} writing={false} stopped={stopped}
              />
            )}
          </div>
        </div>
        <button type="button" className="ch-edge prev" aria-label="Trang trước" disabled={index <= 0} onClick={() => turn.playTurn(BookPageTurn.Previous)}><ChevronLeft aria-hidden="true" /></button>
        <button type="button" className="ch-edge next" aria-label="Trang sau" disabled={index >= lastIndex} onClick={() => turn.playTurn(BookPageTurn.Next)}><ChevronRight aria-hidden="true" /></button>
      </div>
      <ReaderControls acts={actsInBook} paging={paging} index={index} perView={perView} names={names} onTurn={turn.playTurn} onJump={turn.jumpTo} />
    </div>
  );
}
