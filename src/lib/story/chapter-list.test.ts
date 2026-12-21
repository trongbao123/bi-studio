import { describe, expect, it } from "vitest";
import { chapterListSummary, chapterListWindow, chapterNeighbours, type ChapterListRow } from "./chapter-list";

const row = (number: number, status: ChapterListRow["status"] = "approved", words = 100): ChapterListRow => ({ id: number * 10, number, title: `Chương ${number}`, status, words });

describe("AC-3 chapterListSummary", () => {
  it("đếm đã duyệt, chờ duyệt, dàn ý và tổng", () => {
    const rows = [row(1), row(2), row(3, "draft"), row(4, "outline"), row(5, "outline"), row(6, "outline")];
    expect(chapterListSummary(rows)).toEqual({ approved: 2, pending: 1, outline: 3, total: 6 });
  });

  it("danh sách rỗng → toàn 0", () => {
    expect(chapterListSummary([])).toEqual({ approved: 0, pending: 0, outline: 0, total: 0 });
  });
});

describe("AC-3 chapterNeighbours: theo hàng thật, không theo số chương ±1", () => {
  const rows = [row(1), row(2), row(5), row(9)];

  it("số chương đứt quãng: chương 5 có trước là 2, sau là 9", () => {
    const { previous, next } = chapterNeighbours(rows, 50);
    expect(previous?.number).toBe(2);
    expect(next?.number).toBe(9);
  });

  it("hai đầu tắt: chương đầu không có trước, chương cuối không có sau", () => {
    expect(chapterNeighbours(rows, 10)).toEqual({ previous: null, next: rows[1] });
    expect(chapterNeighbours(rows, 90)).toEqual({ previous: rows[2], next: null });
  });

  it("đầu vào không theo thứ tự vẫn theo số chương", () => {
    const shuffled = [rows[3], rows[0], rows[2], rows[1]];
    expect(chapterNeighbours(shuffled, 20).next?.number).toBe(5);
  });

  it("một chương duy nhất hoặc id lạ → không có trước sau", () => {
    expect(chapterNeighbours([row(1)], 10)).toEqual({ previous: null, next: null });
    expect(chapterNeighbours(rows, 12345)).toEqual({ previous: null, next: null });
  });
});

describe("chapterListWindow: trần 300 dòng, quá thì cửa sổ ±30", () => {
  const many = Array.from({ length: 400 }, (_x, index) => row(index + 1));

  it("tới 300 dòng giữ nguyên", () => {
    const rows = many.slice(0, 300);
    expect(chapterListWindow(rows, rows[0].id)).toEqual(rows);
  });

  it("vượt trần: cửa sổ 61 dòng quanh chương hiện tại", () => {
    const window = chapterListWindow(many, many[199].id);
    expect(window).toHaveLength(61);
    expect(window[0].number).toBe(170);
    expect(window.at(-1)?.number).toBe(230);
  });

  it("vượt trần, chương ở sát đầu hoặc cuối: cắt theo biên, vẫn chứa chương hiện tại", () => {
    expect(chapterListWindow(many, many[0].id)[0].number).toBe(1);
    const tail = chapterListWindow(many, many[399].id);
    expect(tail.at(-1)?.number).toBe(400);
    expect(tail.some((entry) => entry.id === many[399].id)).toBe(true);
  });
});
