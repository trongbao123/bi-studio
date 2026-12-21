"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { BookPageTurn } from "@/lib/story/enums/BookPageTurn.enum";
import { alignBookIndex, pageLocation, pageTurnFromKey, pageTurnFromSwipe } from "@/lib/story/chapter-book";
import { buildFace, makeDiv, playLeafTurn } from "./book-dom";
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

/**
 * Điều khiển lật trang: nút, phím mũi tên và kéo ngang; chạy hoạt ảnh quanh gáy hoặc làm mờ khi giảm chuyển động.
 * @param turnInput - Phân trang của sách, số trang hiện cùng lúc và cách tính chữ đầu trang.
 * @returns Hàm lật, nhảy và xử lý kéo, cùng cờ làm mờ.
 */
export function usePageTurn(turnInput: PageTurnInput): PageTurnState {
  const { book, perView, headOf } = turnInput;
  const { bookRef, colsRef, layout, paging, index, goTo, location, chunkStarts, chunkPages } = book;
  const turning = useRef(false);
  const swipeStart = useRef<number | null>(null);
  const [fading, setFading] = useState(false);

  const jumpTo = useCallback((page: number) => {
    goTo(page);
    setFading(true);
  }, [goTo]);

  const playTurn = useCallback((direction: BookPageTurn) => {
    const frame = bookRef.current;
    const cols = colsRef.current;
    const notReady = !frame || !cols || !layout;
    if (notReady || turning.current) {
      return;
    }

    const step = direction === BookPageTurn.Next ? 1 : -1;
    const wantedIndex = index + step * perView;
    const target = alignBookIndex(wantedIndex, paging.pages, perView);
    if (target === index) {
      return;
    }

    const targetChunk = pageLocation(chunkStarts, paging.pages, target).chunk;
    const crossesChunk = targetChunk !== location.chunk;
    if (crossesChunk || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      jumpTo(target);
      return;
    }

    turning.current = true;
    const overlay = makeDiv("ch-flip");
    frame.appendChild(overlay);
    const half = frame.clientWidth / perView;
    const chunkStart = chunkStarts[location.chunk] ?? 0;
    const chunkPageCount = chunkPages[location.chunk] ?? 0;
    const numberOf = (page: number): string => (page === 0 || page >= paging.pages ? "" : String(page + 1));
    const face = (page: number, left: boolean, offset: number) => buildFace({
      page: page - chunkStart, pages: chunkPageCount, numberText: numberOf(page), left: offset, width: half, layout, cols, head: headOf(page, left),
    });
    const finish = () => {
      goTo(target);
      setFading(false);
      overlay.remove();
      turning.current = false;
    };
    playLeafTurn({ overlay, direction, index, target, half, perView, face }).then(finish, finish);
  }, [bookRef, chunkPages, chunkStarts, colsRef, goTo, headOf, index, jumpTo, layout, location.chunk, paging.pages, perView]);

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
