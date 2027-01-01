import { describe, expect, it } from "vitest";
import { BOOKS, bookAfter, MAX_BOOK_FAILURES, MAX_BOOK_STALLS, pickBook } from "./book-shelf";

const [first, second] = BOOKS;
const allDone = Object.fromEntries(BOOKS.map(({ key }, index) => [key, { failures: 0, chapterId: index + 1 }]));

describe("chọn sách", () => {
  it("AC-1: tập đầu tiên máy tự làm là Sherlock Holmes", () => {
    const book = pickBook({});

    expect(book?.author).toBe("Arthur Conan Doyle");
  });

  it("AC-4: viết dở thì làm tiếp đúng cuốn đó, xong rồi mới sang cuốn sau", () => {
    expect(pickBook({ [first.key]: { failures: 1 } })?.key).toBe(first.key);
    expect(pickBook({ [first.key]: { failures: 0, chapterId: 7 } })?.key).toBe(second.key);
  });

  it("AC-4: hỏng đủ số lượt thì bỏ cuốn đó", () => {
    expect(pickBook({ [first.key]: { failures: MAX_BOOK_FAILURES } })?.key).toBe(second.key);
    expect(pickBook({ [first.key]: { failures: 0, stalls: MAX_BOOK_STALLS - 1 } })?.key).toBe(first.key);
    expect(pickBook({ [first.key]: { failures: 0, stalls: MAX_BOOK_STALLS } })?.key).toBe(second.key);
  });

  it("hết sách thì trả null", () => {
    expect(pickBook(allDone)).toBeNull();
  });

  it("biết cuốn kế tiếp để hẹn khán giả, cuốn cuối thì không hẹn", () => {
    expect(bookAfter(first, {})?.key).toBe(second.key);
    expect(bookAfter(first, { [second.key]: { failures: 0, chapterId: 7 } })?.key).toBe(BOOKS[2].key);
    expect(bookAfter(first, allDone)).toBeNull();
  });

  it("AC-1: mỗi cuốn một mã riêng, một nguồn riêng; cùng tuyển tập thì phải khác vụ", () => {
    const keys = BOOKS.map(({ key }) => key);
    const sources = BOOKS.map(({ gutenbergId, story }) => `${gutenbergId} ${story?.from ?? ""}`);

    expect(new Set(keys).size).toBe(BOOKS.length);
    expect(new Set(sources).size).toBe(BOOKS.length);
  });

  it("AC-1: 9 cuốn đầu giữ nguyên mã và thứ tự để bản viết dở không mất", () => {
    expect(BOOKS.slice(0, 9).map(({ key }) => key)).toEqual([
      "cho-san-baskerville", "lupin-dau-holmes", "dau-bo-tu", "bi-an-pho-bow", "chiec-nhan-tinh-co",
      "cay-kim-rong", "thung-lung-khung-khiep", "dau-tay-do", "nha-so-31",
    ]);
  });

  it("AC-1: đủ sách cho một tháng mỗi ngày một tập", () => {
    expect(BOOKS.length).toBeGreaterThanOrEqual(30);
  });

  it("vụ Dải Băng Lốm Đốm đã làm ở tập 1 nên không kể lại", () => {
    expect(BOOKS.some(({ originalTitle }) => /speckled band/i.test(originalTitle))).toBe(false);
  });
});
