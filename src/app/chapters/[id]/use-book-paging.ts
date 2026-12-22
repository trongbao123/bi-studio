"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { BOOK_RESIZE_DEBOUNCE_MS } from "@/lib/story/constants/chapter-page.constant";
import { alignBookIndex, bookLayout, bookPageCount, chunkStartPages, pageLocation, reusableMeasures, type BookLayout, type PageLocation } from "@/lib/story/chapter-book";

/** Kết quả đo một đoạn dàn trang. */
interface ChunkMeasure {
  /** Số trang của đoạn. */
  pages: number;
  /** Trang mở đầu từng hồi trong đoạn, tính trong đoạn. */
  actLocal: Record<number, number>;
}

/** Các đoạn đã đo, gắn với chữ ký bố cục lúc đo để bỏ khi bố cục đổi. */
interface MeasuredChunks {
  /** Chữ ký bố cục lúc đo. */
  signature: string;
  /** Kết quả từng đoạn, null khi chưa đo. */
  items: (ChunkMeasure | null)[];
}

/** Số trang và trang mở đầu từng hồi của cả sách. */
export interface BookPaging {
  /** Tổng số trang (ước lượng cho đoạn chưa đo, chính xác khi `complete`). */
  pages: number;
  /** Trang toàn cục mở đầu của từng hồi đã đo. */
  actPages: Record<number, number>;
  /** Đã đo xong mọi đoạn. */
  complete: boolean;
}

/** Kết quả của hook phân trang. */
export interface BookPagingState {
  /** Khung quyển sách, để đo kích thước. */
  bookRef: RefObject<HTMLDivElement | null>;
  /** Khung nhìn chứa các dòng cột chữ của đoạn đang hiện và đoạn dựng sẵn (mỗi dòng gắn `data-chunk`). */
  vpRef: RefObject<HTMLDivElement | null>;
  /** Dòng cột chữ ẩn dùng để đo từng đoạn. */
  measureRef: RefObject<HTMLDivElement | null>;
  /** Bố cục đã đo, null trước khi đo lần đầu. */
  layout: BookLayout | null;
  /** Số trang và trang đầu hồi. */
  paging: BookPaging;
  /** Chỉ số trang đầu đang hiện (toàn sách). */
  index: number;
  /** Đoạn dàn trang đang hiện và trang trong đoạn. */
  location: PageLocation;
  /** Trang toàn cục đầu của từng đoạn. */
  chunkStarts: number[];
  /** Số trang đã đo của từng đoạn (ước lượng khi chưa đo). */
  chunkPages: number[];
  /** Từng đoạn đã được đo thật (false = số trang mới là ước lượng). */
  chunkMeasured: boolean[];
  /** Đoạn đang được đo trong khung ẩn, null khi đã xong. */
  measuring: number | null;
  /** Đặt chỉ số trang đầu, tự căn theo cặp trang và kẹp trong sách. */
  goTo: (page: number) => void;
}

/** Đầu vào hook phân trang. */
export interface BookPagingInput {
  /** Trọng số (số từ) từng đoạn dàn trang, dùng ước lượng số trang đoạn chưa đo. */
  chunkWeights: number[];
  /** Giá trị đổi khi nội dung đổi, để đo lại. */
  contentKey: string;
  /** Mở ở trang cuối khi đo xong lần đầu. */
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
 * Số trang ước lượng cho đoạn chưa đo, theo tỉ lệ trang trên từ của các đoạn đã đo.
 * @param weights - Trọng số từng đoạn.
 * @param items - Kết quả đo từng đoạn.
 * @returns Số trang ước lượng của từng đoạn (số đo thật nếu có).
 */
function estimatePages(weights: readonly number[], items: readonly (ChunkMeasure | null)[]): number[] {
  const measured = items.flatMap((item, index) => (item ? [{ pages: item.pages, weight: weights[index] }] : []));
  const totalWeight = measured.reduce((sum, entry) => sum + entry.weight, 0);
  const totalPages = measured.reduce((sum, entry) => sum + entry.pages, 0);
  const pagesPerWeight = totalWeight > 0 ? totalPages / totalWeight : 0;
  const estimate = (item: ChunkMeasure | null, index: number): number => (item ? item.pages : Math.max(1, Math.ceil(weights[index] * pagesPerWeight)));

  return items.map(estimate);
}

/**
 * Đo khung sách và dàn trang lười theo từng đoạn: chỉ một đoạn nằm trong khung đo ẩn mỗi lần, chỉ đoạn đang đọc nằm trong khung hiện.
 * Chỉ đo khi mở, khi đổi kích thước cửa sổ (trễ 150ms), khi font tải xong và khi nội dung đổi; không observer, không vòng lặp khung hình.
 * @param pagingOptions - Trọng số đoạn, khoá nội dung, cờ mở ở trang cuối và khoá bố cục.
 * @returns Tham chiếu, bố cục, số trang, vị trí và hàm nhảy trang.
 */
export function useBookPaging(pagingOptions: BookPagingInput): BookPagingState {
  const bookRef = useRef<HTMLDivElement>(null);
  const vpRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const startedAtEnd = useRef(false);
  const [layout, setLayout] = useState<BookLayout | null>(null);
  const [measured, setMeasured] = useState<MeasuredChunks>({ signature: "", items: [] });
  const [index, setIndex] = useState(0);
  const [fontsTick, setFontsTick] = useState(0);
  const { chunkWeights, contentKey } = pagingOptions;
  const signature = `${layout ? Object.values(layout).join(",") : ""}|${contentKey}|${fontsTick}`;
  const items = useMemo(() => reusableMeasures(measured, signature, chunkWeights.length), [measured, signature, chunkWeights.length]);
  const perView = layout?.perView ?? 2;

  const measureFrame = useCallback(() => {
    const book = bookRef.current;
    if (!book) {
      return;
    }

    const next = bookLayout({ width: book.clientWidth, height: book.clientHeight });
    setLayout((previous) => (sameLayout(previous, next) ? previous : next));
  }, []);

  useEffect(() => {
    measureFrame();
    let timer = 0;
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(measureFrame, BOOK_RESIZE_DEBOUNCE_MS);
    };
    window.addEventListener("resize", onResize);
    void document.fonts?.ready.then(() => setFontsTick((tick) => tick + 1));

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, [measureFrame, pagingOptions.layoutKey]);

  const measuring = layout ? items.findIndex((item) => item === null) : -1;
  const measuringChunk = measuring === -1 ? null : measuring;

  useEffect(() => {
    const frame = measureRef.current;
    const notReady = !layout || measuringChunk === null || !frame;
    if (notReady) {
      return;
    }

    const actLocal: Record<number, number> = {};
    frame.querySelectorAll<HTMLElement>("[data-act]").forEach((element) => {
      actLocal[Number(element.dataset.act)] = Math.round(element.offsetLeft / layout.stride);
    });
    const result: ChunkMeasure = { pages: bookPageCount(frame.scrollWidth, layout), actLocal };
    const updated = items.map((item, position) => (position === measuringChunk ? result : item));

    setMeasured({ signature, items: updated });
  }, [layout, measuringChunk, items, signature]);

  const pagesOfChunks = estimatePages(chunkWeights, items);
  const { starts, total } = chunkStartPages(pagesOfChunks);
  const complete = layout !== null && measuringChunk === null;
  const actPages: Record<number, number> = {};
  items.forEach((item, chunk) => {
    for (const [act, local] of Object.entries(item?.actLocal ?? {})) {
      actPages[Number(act)] = starts[chunk] + local;
    }
  });

  useEffect(() => {
    const shouldJumpToEnd = complete && pagingOptions.startAtEnd;
    if (shouldJumpToEnd && !startedAtEnd.current) {
      startedAtEnd.current = true;
      setIndex(alignBookIndex(total, total, perView));
    }
  }, [complete, pagingOptions.startAtEnd, total, perView]);

  const boundedIndex = alignBookIndex(index, total, perView);
  const goTo = (page: number) => setIndex(alignBookIndex(page, total, perView));
  const location = pageLocation(starts, total, boundedIndex);

  const chunkMeasured = items.map((item) => item !== null);

  return { bookRef, vpRef, measureRef, layout, paging: { pages: total, actPages, complete }, index: boundedIndex, location, chunkStarts: starts, chunkPages: pagesOfChunks, chunkMeasured, measuring: measuringChunk, goTo };
}
