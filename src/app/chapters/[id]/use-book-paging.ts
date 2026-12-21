"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { BOOK_RESIZE_DEBOUNCE_MS } from "@/lib/story/constants/chapter-page.constant";
import { alignBookIndex, bookLayout, bookPageCount, type BookLayout } from "@/lib/story/chapter-book";

/** Số trang và trang mở đầu từng hồi sau khi phân trang. */
export interface BookPaging {
  /** Tổng số trang. */
  pages: number;
  /** Trang mở đầu của từng hồi có đoạn văn. */
  actPages: Record<number, number>;
}

/** Kết quả của hook phân trang. */
export interface BookPagingState {
  /** Khung quyển sách, để đo kích thước. */
  bookRef: RefObject<HTMLDivElement | null>;
  /** Dòng cột chữ, để đo bề rộng cuộn và vị trí đầu hồi. */
  colsRef: RefObject<HTMLDivElement | null>;
  /** Bố cục đã đo, null trước khi đo lần đầu. */
  layout: BookLayout | null;
  /** Số trang và trang đầu hồi. */
  paging: BookPaging;
  /** Chỉ số trang đầu đang hiện. */
  index: number;
  /** Đặt chỉ số trang đầu, tự căn theo cặp trang và kẹp trong sách. */
  goTo: (page: number) => void;
}

/** Đầu vào hook phân trang. */
export interface BookPagingInput {
  /** Giá trị đổi khi nội dung đổi, để phân trang lại. */
  contentKey: string;
  /** Mở ở trang cuối khi phân trang xong lần đầu. */
  startAtEnd: boolean;
  /** Giá trị đổi khi khung sách đổi kích thước do bố cục (vd bật chế độ tập trung). */
  layoutKey: string;
}

/**
 * Hai bố cục có giống nhau từng trường không.
 * @param left - Bố cục cũ.
 * @param right - Bố cục mới.
 * @returns Giống nhau.
 */
function sameLayout(left: BookLayout | null, right: BookLayout): boolean {
  return left !== null && Object.keys(right).every((key) => left[key as keyof BookLayout] === right[key as keyof BookLayout]);
}

/**
 * Đo khung sách, phân trang cột chữ bằng pixel cố định và giữ trang đang xem.
 * Chỉ đo khi mở, khi đổi kích thước cửa sổ (trễ 150ms), khi font tải xong và khi nội dung đổi; không observer, không vòng lặp khung hình.
 * @param pagingOptions - Khoá nội dung, cờ mở ở trang cuối và khoá bố cục.
 * @returns Tham chiếu, bố cục, số trang, trang hiện tại và hàm nhảy trang.
 */
export function useBookPaging(pagingOptions: BookPagingInput): BookPagingState {
  const bookRef = useRef<HTMLDivElement>(null);
  const colsRef = useRef<HTMLDivElement>(null);
  const startedAtEnd = useRef(false);
  const [layout, setLayout] = useState<BookLayout | null>(null);
  const [paging, setPaging] = useState<BookPaging>({ pages: 1, actPages: {} });
  const [index, setIndex] = useState(0);
  const [fontsTick, setFontsTick] = useState(0);

  const measure = useCallback(() => {
    const book = bookRef.current;
    if (!book) {
      return;
    }

    const next = bookLayout({ width: book.clientWidth, height: book.clientHeight });
    setLayout((previous) => (sameLayout(previous, next) ? previous : next));
  }, []);

  useEffect(() => {
    measure();
    let timer = 0;
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(measure, BOOK_RESIZE_DEBOUNCE_MS);
    };
    window.addEventListener("resize", onResize);
    void document.fonts?.ready.then(() => setFontsTick((tick) => tick + 1));

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, [measure, pagingOptions.layoutKey]);

  useEffect(() => {
    const cols = colsRef.current;
    if (!layout || !cols) {
      return;
    }

    const pages = bookPageCount(cols.scrollWidth, layout);
    const actPages: Record<number, number> = {};
    cols.querySelectorAll<HTMLElement>("[data-act]").forEach((element) => {
      actPages[Number(element.dataset.act)] = Math.round(element.offsetLeft / layout.stride);
    });
    setPaging((previous) => (previous.pages === pages && JSON.stringify(previous.actPages) === JSON.stringify(actPages) ? previous : { pages, actPages }));
    setIndex((current) => {
      const wantsEnd = pagingOptions.startAtEnd && !startedAtEnd.current;
      startedAtEnd.current = startedAtEnd.current || wantsEnd;

      const wanted = wantsEnd ? pages : current;

      return alignBookIndex(wanted, pages, layout.perView);
    });
  }, [layout, pagingOptions.contentKey, pagingOptions.startAtEnd, fontsTick]);

  const perView = layout?.perView ?? 2;
  const goTo = useCallback((page: number) => setIndex(alignBookIndex(page, paging.pages, perView)), [paging.pages, perView]);

  return { bookRef, colsRef, layout, paging, index, goTo };
}
