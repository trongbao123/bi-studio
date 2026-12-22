import { describe, expect, it } from "vitest";
import { chunkStartPages } from "./chapter-book";
import { BookFrameRole } from "./enums/BookFrameRole.enum";
import { flipPages, frameRole, pageSource, spareChunks, spreadChunks } from "./book-flip";

const PAGES_PER_CHUNK = [7, 5];
const { starts, total } = chunkStartPages(PAGES_PER_CHUNK);

describe("BOOK-FLICKER AC-3 pageSource: mỗi trang toàn cục có đúng một nguồn chữ", () => {
  it("không còn trang trống ở ranh đoạn: mọi trang 0..tổng-1 đều có nguồn, trang 7 là trang đầu của đoạn sau", () => {
    const sources = Array.from({ length: total }, (_unused, page) => pageSource({ starts, pagesPerChunk: PAGES_PER_CHUNK, total, page }));

    expect(sources.every((source) => source !== null)).toBe(true);
    expect(sources[6]).toEqual({ chunk: 0, local: 6 });
    expect(sources[7]).toEqual({ chunk: 1, local: 0 });
  });

  it("ngoài sách hoặc quá số trang đã đo của đoạn → trang trống (null)", () => {
    expect(pageSource({ starts, pagesPerChunk: PAGES_PER_CHUNK, total, page: total })).toBeNull();
    expect(pageSource({ starts, pagesPerChunk: PAGES_PER_CHUNK, total, page: -1 })).toBeNull();
    expect(pageSource({ starts: [0], pagesPerChunk: [3], total: 6, page: 4 })).toBeNull();
  });
});

describe("BOOK-FLICKER AC-3 spreadChunks: các đoạn nằm trong một cặp trang đang hiện", () => {
  it("cặp trọn trong một đoạn → một đoạn; cặp vắt qua ranh đoạn → hai đoạn", () => {
    expect(spreadChunks({ starts, total, index: 4, perView: 2 })).toEqual([0]);
    expect(spreadChunks({ starts, total, index: 6, perView: 2 })).toEqual([0, 1]);
    expect(spreadChunks({ starts, total, index: 8, perView: 2 })).toEqual([1]);
  });

  it("một trang/lượt → luôn một đoạn", () => {
    expect(spreadChunks({ starts, total, index: 7, perView: 1 })).toEqual([1]);
  });
});

describe("BOOK-FLICKER AC-1 flipPages: các trang cần dựng sẵn trước khi lật", () => {
  it("hai trang: cặp hiện tại và cặp đích; một trang: trang hiện tại và trang đích", () => {
    expect(flipPages({ index: 4, target: 6, perView: 2 })).toEqual([4, 5, 6, 7]);
    expect(flipPages({ index: 6, target: 4, perView: 2 })).toEqual([6, 7, 4, 5]);
    expect(flipPages({ index: 3, target: 4, perView: 1 })).toEqual([3, 4]);
  });
});

describe("BOOK-FLICKER AC-1/AC-3 spareChunks: đoạn kề cặp đang hiện, dựng sẵn ẩn để lật không phải dựng giữa chừng", () => {
  it("đoạn đầu → chỉ đoạn sau; đoạn cuối → chỉ đoạn trước; giữa → cả hai", () => {
    expect(spareChunks({ starts, total, index: 0, perView: 2 })).toEqual([1]);
    expect(spareChunks({ starts, total, index: 10, perView: 2 })).toEqual([0]);
    const three = chunkStartPages([4, 4, 4]);
    expect(spareChunks({ starts: three.starts, total: three.total, index: 4, perView: 2 })).toEqual([0, 2]);
  });

  it("cặp vắt qua ranh đoạn → hai đoạn đã hiện, không còn đoạn kề nào ở sách hai đoạn", () => {
    expect(spareChunks({ starts, total, index: 6, perView: 2 })).toEqual([]);
  });
});

describe("BOOK-FLICKER frameRole: dòng cột chữ đổi vai (không dựng lại chữ) khi cặp hiện tại đổi", () => {
  it("đoạn đầu của cặp là chính, đoạn thứ hai là đuôi, còn lại dựng sẵn", () => {
    expect(frameRole(0, [0, 1])).toBe(BookFrameRole.Primary);
    expect(frameRole(1, [0, 1])).toBe(BookFrameRole.Tail);
    expect(frameRole(2, [0, 1])).toBe(BookFrameRole.Spare);
    expect(frameRole(1, [1])).toBe(BookFrameRole.Primary);
  });
});
