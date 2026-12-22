import { describe, expect, it } from "vitest";
import {
  actPageSegments,
  alignBookIndex,
  bookCaption,
  bookLayout,
  bookPageCount,
  chunkParagraphs,
  chunkStartPages,
  pageLocation,
  pendingJumpPage,
  reusableMeasures,
  isActOpeningPage,
  pageTurnFromKey,
  pageTurnFromSwipe,
  runningHead,
  segmentFill,
  segmentPageAt,
  BOOK_MAX_CHUNK_PAGES,
} from "./chapter-book";
import { BookPageTurn } from "./enums/BookPageTurn.enum";

const SPREAD = bookLayout({ width: 1320, height: 700 });
const SINGLE = bookLayout({ width: 600, height: 700 });

describe("bookLayout: kích thước tính bằng pixel cố định từ khung đo được", () => {
  it("chỉ mở hai trang khi khung ≥ 1100px (đủ để mỗi trang giữ chữ 17,5px), hẹp hơn một trang", () => {
    expect(SPREAD.perView).toBe(2);
    expect(SINGLE.perView).toBe(1);
    expect(bookLayout({ width: 1100, height: 700 }).perView).toBe(2);
    expect(bookLayout({ width: 1099, height: 700 }).perView).toBe(1);
  });

  it("khung 808px (màn 1680 có hai cột bên) → một trang, chữ 17,5px", () => {
    const layout = bookLayout({ width: 808, height: 442 });
    expect(layout.perView).toBe(1);
    expect(layout.fontSize).toBe(17.5);
  });

  it("một trang rộng hơn 680px bị giới hạn 680 và căn giữa", () => {
    const layout = bookLayout({ width: 900, height: 700 });
    expect(layout.pageWidth).toBe(680);
    expect(layout.padX).toBe(110);
    expect(layout.viewWidth).toBe(680);
    expect(layout.fontSize).toBe(17.5);
  });

  it("lề ngang kẹp trong 32–52px; bề rộng trang = (W − 4·lề) / 2 khi hai trang", () => {
    expect(SPREAD.padX).toBe(46);
    expect(SPREAD.pageWidth).toBe(Math.floor((1320 - 4 * 46) / 2));
    expect(SPREAD.gap).toBe(2 * 46);
    expect(SPREAD.stride).toBe(SPREAD.pageWidth + SPREAD.gap);
    expect(SPREAD.viewWidth).toBe(2 * SPREAD.pageWidth + SPREAD.gap);
    expect(bookLayout({ width: 1100, height: 700 }).padX).toBe(39);
    expect(bookLayout({ width: 4000, height: 700 }).padX).toBe(52);
  });

  it("một trang: rộng trang = W − 2·lề, khung nhìn = đúng một trang", () => {
    expect(SINGLE.pageWidth).toBe(600 - 2 * SINGLE.padX);
    expect(SINGLE.viewWidth).toBe(SINGLE.pageWidth);
  });

  it("chiều cao vùng chữ = H − 96, tối thiểu 120; luôn là số hữu hạn (không phụ thuộc phần trăm)", () => {
    expect(SPREAD.viewHeight).toBe(700 - 96);
    expect(bookLayout({ width: 1000, height: 100 }).viewHeight).toBe(120);
    expect(Number.isFinite(bookLayout({ width: 0, height: 0 }).viewHeight)).toBe(true);
  });

  it("cỡ chữ theo bề rộng trang: ≥340 → 17,5, ≥300 → 16, còn lại 15,5", () => {
    expect(SPREAD.fontSize).toBe(17.5);
    expect(bookLayout({ width: 400, height: 700 }).fontSize).toBe(16);
    expect(bookLayout({ width: 360, height: 700 }).fontSize).toBe(15.5);
  });
});

describe("bookPageCount: trần 400 trang, không đệm trang trống cuối đoạn", () => {
  it("BOOK-FLICKER AC-4: làm tròn lên theo bước trang, số lẻ giữ nguyên (không đệm trang trống)", () => {
    expect(bookPageCount(SPREAD.stride * 5 - SPREAD.gap, SPREAD)).toBe(5);
    expect(bookPageCount(SPREAD.stride * 6 - SPREAD.gap, SPREAD)).toBe(6);
    expect(bookPageCount(SINGLE.stride * 5 - SINGLE.gap, SINGLE)).toBe(5);
  });

  it("tối thiểu 1 trang; tối đa BOOK_MAX_CHUNK_PAGES (chỉ chặn một đoạn dàn lỗi, không chặn cả sách)", () => {
    expect(bookPageCount(0, SINGLE)).toBe(1);
    expect(bookPageCount(0, SPREAD)).toBe(1);
    expect(bookPageCount(Number.MAX_SAFE_INTEGER, SPREAD)).toBe(BOOK_MAX_CHUNK_PAGES);
    expect(bookPageCount(Number.MAX_SAFE_INTEGER, SINGLE)).toBe(BOOK_MAX_CHUNK_PAGES);
    expect(BOOK_MAX_CHUNK_PAGES).toBe(400);
  });
});

describe("alignBookIndex: kẹp trong sách và căn đầu cặp trang", () => {
  it("hai trang: chỉ số chẵn, không vượt trang cuối; một trang: giữ nguyên", () => {
    expect(alignBookIndex(5, 34, 2)).toBe(4);
    expect(alignBookIndex(99, 34, 2)).toBe(32);
    expect(alignBookIndex(-3, 34, 2)).toBe(0);
    expect(alignBookIndex(5, 34, 1)).toBe(5);
    expect(alignBookIndex(99, 34, 1)).toBe(33);
  });

  it("BOOK-FLICKER AC-4: tổng trang lẻ vẫn tới được trang cuối (trang phải của cặp cuối để trống)", () => {
    expect(alignBookIndex(99, 11, 2)).toBe(10);
    expect(alignBookIndex(99, 12, 2)).toBe(10);
  });

  it("sách ngắn hơn một cặp không âm", () => {
    expect(alignBookIndex(3, 1, 2)).toBe(0);
  });
});

describe("AC-6 hồi trong sách: trang mở hồi, đầu trang chạy, thanh tiến độ", () => {
  const actPages = { 1: 2, 2: 10, 3: 18, 4: 22, 5: 30 };

  it("actPageSegments: đoạn đầu bắt đầu từ trang 0, mỗi hồi tới trang mở hồi kế, hồi cuối tới hết sách", () => {
    expect(actPageSegments(actPages, 34)).toEqual([
      { act: 1, from: 0, to: 10 }, { act: 2, from: 10, to: 18 }, { act: 3, from: 18, to: 22 }, { act: 4, from: 22, to: 30 }, { act: 5, from: 30, to: 34 },
    ]);
  });

  it("hồi không có đoạn bị bỏ khỏi thanh tiến độ", () => {
    expect(actPageSegments({ 1: 2, 4: 12 }, 20).map((segment) => segment.act)).toEqual([1, 4]);
    expect(actPageSegments({}, 8)).toEqual([]);
  });

  it("isActOpeningPage: trang bìa (0) và các trang mở hồi", () => {
    expect(isActOpeningPage(0, actPages)).toBe(true);
    expect(isActOpeningPage(10, actPages)).toBe(true);
    expect(isActOpeningPage(11, actPages)).toBe(false);
  });

  it("runningHead: trang mở hồi không có đầu trang; trang trái hai trang là tên truyện; trang còn lại là Hồi n · tên", () => {
    const names = { 1: "Bến xe", 2: "Căn phòng", 3: "Zalo", 4: "Bữa cơm", 5: "Giỗ bố" };
    const input = { actPages, actNames: names, seriesTitle: "Chuyện Đời Lắng Đọng" };
    expect(runningHead({ ...input, page: 10, leftOfSpread: true, perView: 2 })).toBe("");
    expect(runningHead({ ...input, page: 12, leftOfSpread: true, perView: 2 })).toBe("Chuyện Đời Lắng Đọng");
    expect(runningHead({ ...input, page: 13, leftOfSpread: false, perView: 2 })).toBe("Hồi 2 · Căn phòng");
    expect(runningHead({ ...input, page: 12, leftOfSpread: true, perView: 1 })).toBe("Hồi 2 · Căn phòng");
    expect(runningHead({ ...input, page: 1, leftOfSpread: false, perView: 2 })).toBe("Chuyện Đời Lắng Đọng");
  });

  it("segmentFill: tỉ lệ đã đọc của đoạn tới trang cuối đang hiện, kẹp 0–1", () => {
    const segment = { act: 2, from: 10, to: 18 };
    expect(segmentFill(segment, 10)).toBe(0);
    expect(segmentFill(segment, 14)).toBe(0.5);
    expect(segmentFill(segment, 99)).toBe(1);
    expect(segmentFill(segment, 0)).toBe(0);
  });

  it("segmentPageAt: bấm vào đoạn ở tỉ lệ f nhảy tới trang tương ứng, không vượt trang cuối của đoạn", () => {
    const segment = { act: 2, from: 10, to: 18 };
    expect(segmentPageAt(segment, 0)).toBe(10);
    expect(segmentPageAt(segment, 0.5)).toBe(14);
    expect(segmentPageAt(segment, 1)).toBe(17);
  });
});

describe("bookCaption và điều khiển lật trang", () => {
  it("hai trang 'Trang 1–2 / 34', một trang 'Trang 1 / 34', trang cuối lẻ không vượt tổng", () => {
    expect(bookCaption({ index: 0, pages: 34, perView: 2 })).toBe("Trang 1–2 / 34");
    expect(bookCaption({ index: 0, pages: 34, perView: 1 })).toBe("Trang 1 / 34");
    expect(bookCaption({ index: 33, pages: 34, perView: 2 })).toBe("Trang 34 / 34");
  });

  it("phím ← → và kéo ngang trên 50px mới lật trang; kéo ngắn thì không", () => {
    expect(pageTurnFromKey("ArrowRight")).toBe(BookPageTurn.Next);
    expect(pageTurnFromKey("ArrowLeft")).toBe(BookPageTurn.Previous);
    expect(pageTurnFromKey("a")).toBeNull();
    expect(pageTurnFromSwipe(-51)).toBe(BookPageTurn.Next);
    expect(pageTurnFromSwipe(51)).toBe(BookPageTurn.Previous);
    expect(pageTurnFromSwipe(50)).toBeNull();
    expect(pageTurnFromSwipe(-50)).toBeNull();
  });
});

describe("AC-6 sách dàn trang lười theo đoạn: không còn trần cứng cho cả sách", () => {
  it("chunkParagraphs: gom đoạn tới ngưỡng từ, mỗi đoạn chia ít nhất một đoạn văn", () => {
    expect(chunkParagraphs([100, 100, 100, 100, 100], 250)).toEqual([{ from: 0, to: 2 }, { from: 2, to: 4 }, { from: 4, to: 5 }]);
    expect(chunkParagraphs([900], 250)).toEqual([{ from: 0, to: 1 }]);
    expect(chunkParagraphs([300, 10, 10], 250)).toEqual([{ from: 0, to: 1 }, { from: 1, to: 3 }]);
  });

  it("chunkParagraphs: không đoạn nào vẫn có một chunk rỗng chứa trang đầu sách", () => {
    expect(chunkParagraphs([], 250)).toEqual([{ from: 0, to: 0 }]);
  });

  it("BOOK-FLICKER AC-4: chunkStartPages nối liền, chunk sau mở ngay trang kế (không trang trống cuối đoạn)", () => {
    expect(chunkStartPages([5, 3])).toEqual({ starts: [0, 5], total: 8 });
    expect(chunkStartPages([7, 5])).toEqual({ starts: [0, 7], total: 12 });
    expect(chunkStartPages([5, 3])).toEqual({ starts: [0, 5], total: 8 });
    expect(chunkStartPages([])).toEqual({ starts: [], total: 0 });
  });

  it("chunkStartPages: sách dài hơn 400 trang vẫn cộng đủ", () => {
    const pages = Array.from({ length: 12 }, () => 60);
    expect(chunkStartPages(pages).total).toBe(720);
  });

  it("pageLocation: trang toàn cục → chunk và trang trong chunk; vượt cuối thì dồn về trang cuối", () => {
    const { starts, total } = chunkStartPages([5, 3]);
    expect(pageLocation(starts, total, 0)).toEqual({ chunk: 0, local: 0 });
    expect(pageLocation(starts, total, 4)).toEqual({ chunk: 0, local: 4 });
    expect(pageLocation(starts, total, 5)).toEqual({ chunk: 1, local: 0 });
    expect(pageLocation(starts, total, 7)).toEqual({ chunk: 1, local: 2 });
    expect(pageLocation(starts, total, 99)).toEqual({ chunk: 1, local: 2 });
    expect(pageLocation(starts, total, -4)).toEqual({ chunk: 0, local: 0 });
  });
});

describe("AC-8 pendingJumpPage: nhảy hồi chỉ chốt sau khi trang đã tính", () => {
  const jump = { act: 3, nonce: 2 };

  it("không có yêu cầu → không việc gì", () => {
    expect(pendingJumpPage({ jump: null, actPages: {}, complete: true })).toEqual({ page: null, settled: false });
  });

  it("hồi đã có trang → nhảy và chốt", () => {
    expect(pendingJumpPage({ jump, actPages: { 3: 18 }, complete: false })).toEqual({ page: 18, settled: true });
  });

  it("chưa tính xong và chưa có trang hồi → chờ, chưa chốt (không nuốt yêu cầu)", () => {
    expect(pendingJumpPage({ jump, actPages: {}, complete: false })).toEqual({ page: null, settled: false });
  });

  it("tính xong mà hồi không có đoạn → chốt không nhảy", () => {
    expect(pendingJumpPage({ jump, actPages: { 1: 2 }, complete: true })).toEqual({ page: null, settled: true });
  });
});

describe("reusableMeasures: dùng lại kết quả đo chỉ khi cả chữ ký và số đoạn dàn trang còn khớp", () => {
  const items = [{ pages: 4 }, null, { pages: 6 }];

  it("khớp cả chữ ký lẫn số đoạn → giữ nguyên kết quả", () => {
    expect(reusableMeasures({ signature: "a", items }, "a", 3)).toEqual(items);
  });

  it("chữ ký đổi → đo lại từ đầu (toàn null, đúng số đoạn)", () => {
    expect(reusableMeasures({ signature: "a", items }, "b", 3)).toEqual([null, null, null]);
  });

  it("số đoạn đổi dù chữ ký giữ nguyên → đo lại, không trả mảng lệch độ dài", () => {
    expect(reusableMeasures({ signature: "a", items }, "a", 2)).toEqual([null, null]);
    expect(reusableMeasures({ signature: "a", items }, "a", 5)).toHaveLength(5);
  });
});
