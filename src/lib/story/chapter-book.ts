import {
  BOOK_FONT_MIN,
  BOOK_FONT_STEPS,
  BOOK_MAX_PAGES,
  BOOK_MIN_PAGE_WIDTH,
  BOOK_MIN_VIEW_HEIGHT,
  BOOK_PAD_X_RANGE,
  BOOK_PAD_X_RATIO,
  BOOK_PAD_Y,
  BOOK_SINGLE_MAX_PAGE_WIDTH,
  BOOK_SINGLE_PAD_COUNT,
  BOOK_SPREAD_PAD_COUNT,
  BOOK_SPREAD_MIN_WIDTH,
  BOOK_SWIPE_MIN_PX,
} from "./constants/chapter-page.constant";
import { BookPageTurn } from "./enums/BookPageTurn.enum";

export { BOOK_MAX_PAGES };

/** Khung sách đo được, pixel. */
export interface BookFrame {
  /** Bề rộng khung sách. */
  width: number;
  /** Chiều cao khung sách. */
  height: number;
}

/** Bố cục cột chữ của sách, mọi giá trị là pixel cố định tính từ khung đo được. */
export interface BookLayout {
  /** Số trang hiện cùng lúc: 2 khi mở sách, 1 khi hẹp. */
  perView: number;
  /** Lề ngang của trang. */
  padX: number;
  /** Lề trên của vùng chữ. */
  padTop: number;
  /** Bề rộng một trang chữ. */
  pageWidth: number;
  /** Khoảng cách giữa hai cột chữ liền nhau. */
  gap: number;
  /** Bước dịch một trang. */
  stride: number;
  /** Bề rộng vùng chữ nhìn thấy. */
  viewWidth: number;
  /** Chiều cao vùng chữ. */
  viewHeight: number;
  /** Cỡ chữ. */
  fontSize: number;
}

/** Một đoạn của thanh tiến độ, ứng với một hồi. */
export interface BookSegment {
  /** Số hồi. */
  act: number;
  /** Trang đầu của đoạn. */
  from: number;
  /** Trang ngay sau trang cuối của đoạn. */
  to: number;
}

/** Đầu vào đầu trang chạy. */
export interface RunningHeadInput {
  /** Chỉ số trang, đếm từ 0. */
  page: number;
  /** Trang nằm bên trái của cặp trang. */
  leftOfSpread: boolean;
  /** Số trang hiện cùng lúc. */
  perView: number;
  /** Trang mở đầu của từng hồi. */
  actPages: Record<number, number>;
  /** Tên từng hồi. */
  actNames: Record<number, string>;
  /** Tên truyện. */
  seriesTitle: string;
}

/** Đầu vào chú thích vị trí đọc. */
export interface BookCaptionInput {
  /** Chỉ số trang đầu đang hiện, đếm từ 0. */
  index: number;
  /** Tổng số trang. */
  pages: number;
  /** Số trang hiện cùng lúc. */
  perView: number;
}

/**
 * Kẹp một số vào khoảng.
 * @param value - Giá trị.
 * @param min - Cận dưới.
 * @param max - Cận trên.
 * @returns Giá trị trong [min, max].
 */
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Cỡ chữ theo bề rộng trang.
 * @param pageWidth - Bề rộng một trang chữ.
 * @returns Cỡ chữ, pixel.
 */
function fontSizeFor(pageWidth: number): number {
  const step = BOOK_FONT_STEPS.find((candidate) => pageWidth >= candidate.from);

  return step ? step.size : BOOK_FONT_MIN;
}

/**
 * Bố cục sách từ khung đo được: bề rộng, chiều cao và cỡ chữ đều là pixel cố định, không phụ thuộc phần trăm.
 * @param frame - Bề rộng và chiều cao khung sách.
 * @returns Bố cục cột chữ.
 */
export function bookLayout(frame: BookFrame): BookLayout {
  const spread = frame.width >= BOOK_SPREAD_MIN_WIDTH;
  const perView = spread ? 2 : 1;
  const ratio = spread ? BOOK_PAD_X_RATIO.spread : BOOK_PAD_X_RATIO.single;
  const idealPadX = Math.round(frame.width * ratio);
  const padX = clamp(idealPadX, BOOK_PAD_X_RANGE.min, BOOK_PAD_X_RANGE.max);
  const spreadPads = BOOK_SPREAD_PAD_COUNT * padX;
  const singlePads = BOOK_SINGLE_PAD_COUNT * padX;
  const spreadFree = frame.width - spreadPads;
  const spreadWidth = Math.floor(spreadFree / perView);
  const singleWidth = frame.width - singlePads;
  const cappedSingle = Math.min(BOOK_SINGLE_MAX_PAGE_WIDTH, singleWidth);
  const rawPageWidth = spread ? spreadWidth : cappedSingle;
  const pageWidth = Math.max(BOOK_MIN_PAGE_WIDTH, rawPageWidth);
  const freeWidth = frame.width - pageWidth;
  const centeredPadX = Math.floor(freeWidth / BOOK_SINGLE_PAD_COUNT);
  const sidePadX = spread ? padX : Math.max(padX, centeredPadX);
  const gap = BOOK_SINGLE_PAD_COUNT * sidePadX;
  const betweenPages = (perView - 1) * gap;
  const viewWidth = perView * pageWidth + betweenPages;
  const verticalPads = BOOK_SINGLE_PAD_COUNT * BOOK_PAD_Y;
  const freeHeight = frame.height - verticalPads;
  const viewHeight = Math.max(BOOK_MIN_VIEW_HEIGHT, freeHeight);
  const stride = pageWidth + gap;
  const fontSize = fontSizeFor(pageWidth);

  return { perView, padX: sidePadX, padTop: BOOK_PAD_Y, pageWidth, gap, stride, viewWidth, viewHeight, fontSize };
}

/**
 * Số trang của sách từ bề rộng cuộn của dòng cột chữ; chẵn khi mở hai trang, tối đa BOOK_MAX_PAGES.
 * @param scrollWidth - Bề rộng cuộn đo được của dòng cột chữ.
 * @param layout - Bố cục sách.
 * @returns Số trang.
 */
export function bookPageCount(scrollWidth: number, layout: BookLayout): number {
  const columnsWidth = scrollWidth + layout.gap;
  const measured = Math.ceil(columnsWidth / layout.stride);
  const bounded = clamp(measured, 1, BOOK_MAX_PAGES);
  const needsEven = layout.perView === 2 && bounded % 2 === 1;

  return needsEven ? bounded + 1 : bounded;
}

/**
 * Chỉ số trang đầu hợp lệ: nằm trong sách và là đầu của một cặp trang.
 * @param index - Chỉ số mong muốn.
 * @param pages - Tổng số trang.
 * @param perView - Số trang hiện cùng lúc.
 * @returns Chỉ số trang đầu đã căn.
 */
export function alignBookIndex(index: number, pages: number, perView: number): number {
  const lastStart = Math.max(0, pages - perView);
  const bounded = clamp(index, 0, lastStart);

  return bounded - (bounded % perView);
}

/**
 * Các đoạn của thanh tiến độ: mỗi hồi có đoạn, đoạn đầu bắt đầu từ trang 0, đoạn cuối chạy tới hết sách.
 * @param actPages - Trang mở đầu của từng hồi có đoạn văn.
 * @param pages - Tổng số trang.
 * @returns Danh sách đoạn theo thứ tự hồi.
 */
export function actPageSegments(actPages: Record<number, number>, pages: number): BookSegment[] {
  const acts = Object.keys(actPages).map(Number).sort((a, b) => a - b);
  const toSegment = (act: number, index: number): BookSegment => {
    const nextAct = acts[index + 1];
    const to = actPages[nextAct] ?? pages;
    const from = index === 0 ? 0 : actPages[act];

    return { act, from, to };
  };

  return acts.map(toSegment);
}

/**
 * Trang bìa hoặc trang mở đầu một hồi.
 * @param page - Chỉ số trang.
 * @param actPages - Trang mở đầu của từng hồi.
 * @returns Là trang mở đầu.
 */
export function isActOpeningPage(page: number, actPages: Record<number, number>): boolean {
  return page === 0 || Object.values(actPages).includes(page);
}

/**
 * Hồi chứa trang `page`: hồi mở gần nhất không sau trang đó, 0 khi chưa tới hồi nào.
 * @param page - Chỉ số trang.
 * @param actPages - Trang mở đầu của từng hồi.
 * @returns Số hồi, 0 khi chưa có.
 */
function actOfPage(page: number, actPages: Record<number, number>): number {
  const opened = Object.entries(actPages).filter(([, start]) => start <= page).map(([act]) => Number(act));
  const latest = opened.length === 0 ? 0 : Math.max(...opened);

  return latest;
}

/**
 * Đầu trang chạy: trống ở trang mở hồi, tên truyện ở trang trái khi mở hai trang, còn lại "Hồi n · tên".
 * @param head - Vị trí trang, bố cục và tên các hồi.
 * @returns Chữ đầu trang.
 */
export function runningHead(head: RunningHeadInput): string {
  if (isActOpeningPage(head.page, head.actPages)) {
    return "";
  }

  if (head.perView === 2 && head.leftOfSpread) {
    return head.seriesTitle;
  }

  const act = actOfPage(head.page, head.actPages);
  if (act === 0) {
    return head.seriesTitle;
  }

  const name = head.actNames[act] ?? "";
  const label = `Hồi ${act} · ${name}`;

  return label.trimEnd();
}

/**
 * Tỉ lệ đã đọc của một đoạn khi các trang tới `visibleEnd` (không gồm) đã hiện.
 * @param segment - Đoạn của một hồi.
 * @param visibleEnd - Chỉ số trang ngay sau trang cuối đang hiện.
 * @returns Tỉ lệ 0-1.
 */
export function segmentFill(segment: BookSegment, visibleEnd: number): number {
  const length = Math.max(1, segment.to - segment.from);
  const read = visibleEnd - segment.from;

  return clamp(read / length, 0, 1);
}

/**
 * Trang tương ứng khi bấm vào đoạn tại tỉ lệ `fraction`, không vượt trang cuối của đoạn.
 * @param segment - Đoạn của một hồi.
 * @param fraction - Vị trí bấm trong đoạn, 0-1.
 * @returns Chỉ số trang cần nhảy tới.
 */
export function segmentPageAt(segment: BookSegment, fraction: number): number {
  const length = segment.to - segment.from;
  const offset = clamp(fraction, 0, 1) * length;
  const target = Math.round(segment.from + offset);

  return Math.min(segment.to - 1, target);
}

/**
 * Chú thích vị trí đọc: "Trang 1–2 / 34" hoặc "Trang 1 / 34".
 * @param caption - Trang đầu đang hiện, tổng trang và số trang hiện cùng lúc.
 * @returns Chuỗi chú thích.
 */
export function bookCaption(caption: BookCaptionInput): string {
  const first = caption.index + 1;
  const last = Math.min(caption.pages, caption.index + caption.perView);
  const single = caption.perView === 1 || last === first;
  const range = single ? `${first}` : `${first}–${last}`;
  const text = `Trang ${range} / ${caption.pages}`;

  return text;
}

/**
 * Chiều lật trang từ phím mũi tên.
 * @param key - Giá trị `KeyboardEvent.key`.
 * @returns Chiều lật, null khi không phải phím lật trang.
 */
export function pageTurnFromKey(key: string): BookPageTurn | null {
  if (key === "ArrowRight") {
    return BookPageTurn.Next;
  }

  return key === "ArrowLeft" ? BookPageTurn.Previous : null;
}

/**
 * Chiều lật trang từ quãng kéo ngang: kéo sang trái lật tới, sang phải lật lùi; ngắn hơn ngưỡng thì không lật.
 * @param deltaX - Quãng kéo ngang, pixel (dương = sang phải).
 * @returns Chiều lật, null khi kéo quá ngắn.
 */
export function pageTurnFromSwipe(deltaX: number): BookPageTurn | null {
  if (deltaX < -BOOK_SWIPE_MIN_PX) {
    return BookPageTurn.Next;
  }

  return deltaX > BOOK_SWIPE_MIN_PX ? BookPageTurn.Previous : null;
}
