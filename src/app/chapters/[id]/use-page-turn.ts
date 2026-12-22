"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { flushSync } from "react-dom";
import { BookPageTurn } from "@/lib/story/enums/BookPageTurn.enum";
import { BOOK_CHUNK_ATTRIBUTE } from "@/lib/story/constants/chapter-page.constant";
import { alignBookIndex, pageTurnFromKey, pageTurnFromSwipe } from "@/lib/story/chapter-book";
import { pageSource } from "@/lib/story/book-flip";
import { buildFace, makeDiv, playLeafTurn, settleTurn } from "./book-dom";
import type { BookLayout } from "@/lib/story/chapter-book";
import type { BookPagingState } from "./use-book-paging";

/** Đầu vào hook lật trang. */
export interface PageTurnInput {
  /** Trạng thái phân trang của sách. */
  book: BookPagingState;
  /** Số trang hiện cùng lúc. */
  perView: number;
  /** Chữ đầu trang theo trang và bên trái hay phải. */
  headOf: (page: number, left: boolean) => string;
}

/** Kết quả của hook lật trang. */
export interface PageTurnState {
  /** Đang phát hiệu ứng làm mờ (khi nhảy trang hoặc giảm chuyển động). */
  fading: boolean;
  /** Kết thúc hiệu ứng làm mờ (gọi khi hoạt ảnh CSS xong). */
  endFade: () => void;
  /** Lật một trang, có hoạt ảnh quanh gáy sách. */
  playTurn: (direction: BookPageTurn) => void;
  /** Nhảy thẳng tới một trang có làm mờ. */
  jumpTo: (page: number) => void;
  /** Bắt đầu một lượt kéo ngang. */
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  /** Kết thúc lượt kéo ngang, lật trang nếu kéo đủ xa. */
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
}

/** Đầu vào dựng hàm tạo mặt trang cho một lượt lật. */
interface FaceBuilderInput {
  /** Khung nhìn chứa các dòng cột chữ của các đoạn. */
  viewport: HTMLElement;
  /** Trạng thái phân trang của sách. */
  book: BookPagingState;
  /** Bố cục sách đã đo. */
  layout: BookLayout;
  /** Bề rộng một nửa quyển sách. */
  half: number;
  /** Chữ đầu trang theo trang và bên trái hay phải. */
  headOf: (page: number, left: boolean) => string;
}

/**
 * Tạo hàm dựng mặt trang: chữ lấy từ dòng cột chữ của đúng đoạn chứa trang (đoạn đang hiện hoặc đoạn dựng sẵn).
 * @param context - Khung nhìn, phân trang, bố cục, bề rộng nửa sách và cách tính chữ đầu trang.
 * @returns Hàm dựng mặt trang theo trang toàn cục, bên trái hay phải và vị trí ngang.
 */
function faceBuilder(context: FaceBuilderInput): (page: number, left: boolean, offset: number) => HTMLElement {
  const { viewport, book, layout, half, headOf } = context;

  return (page, left, offset) => {
    const source = pageSource({ starts: book.chunkStarts, pagesPerChunk: book.chunkPages, total: book.paging.pages, page });
    const cols = source ? viewport.querySelector<HTMLElement>(`[${BOOK_CHUNK_ATTRIBUTE}="${source.chunk}"]`) : null;
    const local = source ? source.local : 0;
    const numberText = page === 0 || page >= book.paging.pages ? "" : String(page + 1);

    return buildFace({ page: local, numberText, left: offset, width: half, layout, cols, head: headOf(page, left) });
  };
}

/**
 * Điều khiển lật trang: nút, phím mũi tên và kéo ngang; chạy hoạt ảnh quanh gáy hoặc làm mờ khi giảm chuyển động.
 * @param turnInput - Phân trang của sách, số trang hiện cùng lúc và cách tính chữ đầu trang.
 * @returns Hàm lật, nhảy và xử lý kéo, cùng cờ làm mờ.
 */
export function usePageTurn(turnInput: PageTurnInput): PageTurnState {
  const { book, perView, headOf } = turnInput;
  const { bookRef, vpRef, layout, paging, index, goTo } = book;
  const turning = useRef(false);
  const swipeStart = useRef<number | null>(null);
  const [fading, setFading] = useState(false);

  const jumpTo = useCallback((page: number) => {
    goTo(page);
    setFading(true);
  }, [goTo]);

  const playTurn = useCallback((direction: BookPageTurn) => {
    const frame = bookRef.current;
    const viewport = vpRef.current;
    const notReady = !frame || !viewport || !layout;
    if (notReady || turning.current) {
      return;
    }

    const step = direction === BookPageTurn.Next ? 1 : -1;
    const wantedIndex = index + step * perView;
    const target = alignBookIndex(wantedIndex, paging.pages, perView);
    if (target === index) {
      return;
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      jumpTo(target);
      return;
    }

    turning.current = true;
    const overlay = makeDiv("ch-flip");
    frame.appendChild(overlay);
    const half = frame.clientWidth / perView;
    const face = faceBuilder({ viewport, book, layout, half, headOf });
    const commit = () => flushSync(() => {
      goTo(target);
      setFading(false);
    });
    const finish = () => {
      try {
        settleTurn({ overlay, commit });
      } finally {
        turning.current = false;
      }
    };
    playLeafTurn({ overlay, direction, index, target, half, perView, face }).then(finish, finish);
  }, [bookRef, book, vpRef, goTo, headOf, index, jumpTo, layout, paging.pages, perView]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const field = document.activeElement;
      const inTextarea = field instanceof HTMLTextAreaElement;
      const inTextInput = field instanceof HTMLInputElement && field.type !== "range";
      const turn = inTextarea || inTextInput ? null : pageTurnFromKey(event.key);
      if (turn !== null) {
        playTurn(turn);
      }
    };
    document.addEventListener("keydown", onKey);

    return () => document.removeEventListener("keydown", onKey);
  }, [playTurn]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const onControl = (event.target as HTMLElement).closest("button, a");
    swipeStart.current = onControl ? null : event.clientX;
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (swipeStart.current === null) {
      return;
    }

    const deltaX = event.clientX - swipeStart.current;
    const turn = pageTurnFromSwipe(deltaX);

    swipeStart.current = null;
    if (turn !== null) {
      playTurn(turn);
    }
  };

  const endFade = useCallback(() => setFading(false), []);

  return { fading, endFade, playTurn, jumpTo, onPointerDown, onPointerUp };
}
