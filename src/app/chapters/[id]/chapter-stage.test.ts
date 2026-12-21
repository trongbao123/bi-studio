import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BookPaper } from "@/lib/story/enums/BookPaper.enum";
import { ChapterPageState } from "@/lib/story/enums/ChapterPageState.enum";
import { ChapterStageView } from "@/lib/story/enums/ChapterStageView.enum";
import { ChapterProgressNoteKind } from "@/lib/story/enums/ChapterProgressNoteKind.enum";
import { ChapterReader } from "./chapter-reader";
import { ChapterStage } from "./chapter-stage";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }) }));

const CONTENT = ["Mến chào quý cô bác đang lắng nghe.", "Bà Sen ngồi ở bến xe từ sáng.", "Trâm đến phòng trọ trách mẹ.", "Hai con cãi nhau trên Zalo.", "Bà nhận phụ bếp quán chị Nga."].join("\n\n");
const ACT_STARTS = [{ paragraphIndex: 0, act: 1 }, { paragraphIndex: 2, act: 2 }, { paragraphIndex: 4, act: 3 }];
const NAMES = ["Bến xe", "Căn phòng", "Zalo", "Bữa cơm", "Giỗ bố"];
const saveAction = async () => ({});

const stage = (overrides: Partial<Parameters<typeof ChapterStage>[0]> = {}) => renderToStaticMarkup(createElement(ChapterStage, {
  chapterId: 40, state: ChapterPageState.PendingReview, defaultView: ChapterStageView.Read, canEdit: true, words: 26_955, title: "Hai Con Trai", outline: "Lời hứa: x", content: CONTENT,
  summary: "", seriesTitle: "Chuyện Đời Lắng Đọng", chapterNumber: 40, promise: "Bà Sen tự đứng dậy.", facts: [{ label: "Người kể", value: "ngôi thứ ba" }], actStarts: ACT_STARTS, actNames: NAMES,
  saveAction, cards: createElement("p", null, "THẺ-HỒI"), outlineTable: createElement("p", null, "BẢNG-DÀN-Ý"), banner: null, heldEditor: null, note: null, ...overrides,
}));

describe("AC-5 ChapterStage", () => {
  it("ba chế độ có aria-pressed; mặc định theo defaultView", () => {
    const html = stage();
    expect(html).toMatch(/aria-pressed="true"[^>]*>Đọc</);
    expect(html).toMatch(/aria-pressed="false"[^>]*>Thẻ</);
    expect(html).toMatch(/aria-pressed="false"[^>]*>Dàn ý</);
    const cards = stage({ defaultView: ChapterStageView.Cards });
    expect(cards).toContain("THẺ-HỒI");
    expect(cards).not.toContain("BẢNG-DÀN-Ý");
    expect(stage({ defaultView: ChapterStageView.Outline })).toContain("BẢNG-DÀN-Ý");
  });

  it("Sửa chữ chỉ hiện khi canEdit; Copy chữ tắt khi chương rỗng; số từ thêm '(đang tăng)' khi Writing", () => {
    expect(stage()).toContain("Sửa chữ");
    expect(stage({ canEdit: false })).not.toContain("Sửa chữ");
    expect(stage()).not.toMatch(/disabled=""[^>]*>[^<]*<[^>]*>[^<]*Copy chữ/);
    expect(stage({ content: "" , defaultView: ChapterStageView.Cards })).toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Copy chữ/);
    expect(stage({ state: ChapterPageState.Writing, canEdit: false })).toContain("(đang tăng)");
    expect(stage()).not.toContain("(đang tăng)");
    expect(stage()).toContain("26.955");
  });

  it("AC-13/AC-14 Held hiện editor ở chế độ Đọc; Error có callout role=alert với lý do; banner chờ viết lại ở đầu", () => {
    const held = stage({ state: ChapterPageState.Held, canEdit: false, heldEditor: createElement("p", null, "EDITOR-HELD"), banner: createElement("p", null, "ĐANG-CHỜ-VIẾT-LẠI") });
    expect(held).toContain("EDITOR-HELD");
    expect(held.indexOf("ĐANG-CHỜ-VIẾT-LẠI")).toBeLessThan(held.indexOf("EDITOR-HELD"));
    const error = stage({ state: ChapterPageState.Error, note: { kind: ChapterProgressNoteKind.Failed, reason: "Gemini trả về rỗng" } });
    expect(error).toContain('role="alert"');
    expect(error).toContain("Gemini trả về rỗng");
  });
});

describe("AC-13 không mất dữ liệu khi đổi chế độ", () => {
  const hiddenEditor = /hidden=""[^>]*>(?:(?!<\/div>).)*EDITOR-HELD/s;
  const held = (view: ChapterStageView) => stage({ state: ChapterPageState.Held, canEdit: false, defaultView: view, heldEditor: createElement("p", null, "EDITOR-HELD") });

  it("Held: editor luôn được dựng (nút Lưu và dựng lại luôn có form đích); ở Thẻ/Dàn ý chỉ bị ẩn bằng thuộc tính hidden", () => {
    expect(held(ChapterStageView.Cards)).toMatch(hiddenEditor);
    expect(held(ChapterStageView.Outline)).toMatch(hiddenEditor);
    expect(held(ChapterStageView.Read)).toContain("EDITOR-HELD");
    expect(held(ChapterStageView.Read)).not.toMatch(hiddenEditor);
  });

  it("chương xong lượt viết có lý do dưới ngưỡng: hiện ghi chú trạng thái (role=status) kèm lý do", () => {
    const html = stage({ note: { kind: ChapterProgressNoteKind.Finished, reason: "dưới ngưỡng — chờ chủ kênh duyệt: mở đầu lặp" } });
    expect(html).toContain('role="status"');
    expect(html).toContain("mở đầu lặp");
  });
});

describe("AC-6 ChapterReader (quyển sách)", () => {
  const reader = renderToStaticMarkup(createElement(ChapterReader, {
    content: CONTENT, title: "Hai Con Trai", seriesTitle: "Chuyện Đời Lắng Đọng", chapterNumber: 40, promise: "Bà Sen tự đứng dậy.",
    facts: [{ label: "Người kể", value: "ngôi thứ ba" }], actStarts: ACT_STARTS, actNames: NAMES, paper: BookPaper.Dark,
  }));

  it("trang đầu có tên truyện, số chương, tiêu đề, lời hứa và dàn ý; mọi đoạn có trong DOM", () => {
    expect(reader).toContain("Chuyện Đời Lắng Đọng · Chương 40");
    expect(reader).toContain("<h1>Hai Con Trai</h1>");
    expect(reader).toContain("Bà Sen tự đứng dậy.");
    expect(reader).toContain("Người kể");
    expect(reader).toContain("Mến chào quý cô bác");
    expect(reader).toContain("Bà nhận phụ bếp");
  });

  it("trang mở hồi: nhãn HỒI + tên hồi + đoạn đầu có chữ cái lớn", () => {
    expect(reader).toContain("HỒI MỘT");
    expect(reader).toContain("HỒI HAI");
    expect(reader).toContain("HỒI BA");
    expect(reader).toContain("Căn phòng");
    expect(reader.match(/class="first drop"/g)).toHaveLength(3);
  });

  it("có hồi thì hiện hàng Nhảy tới Hồi 1-5", () => {
    expect(reader).toContain("Nhảy tới");
  });

  it("điều khiển: nút trang trước/sau, thanh tiến độ theo hồi, nhảy tới Hồi 1–5", () => {
    expect(reader).toContain('aria-label="Trang trước"');
    expect(reader).toContain('aria-label="Trang sau"');
    expect(reader).toContain('aria-label="Tiến độ đọc theo hồi"');
    for (const act of [1, 2, 3, 4, 5]) {
      expect(reader).toContain(`>Hồi ${act}</button>`);
    }
  });

  it("truyện không có hồi: không có nhãn HỒI", () => {
    const flat = renderToStaticMarkup(createElement(ChapterReader, {
      content: CONTENT, title: "T", seriesTitle: "S", chapterNumber: 1, promise: null, facts: [], actStarts: [], actNames: NAMES, paper: BookPaper.Dark,
    }));
    expect(flat).not.toContain("HỒI");
    expect(flat).not.toContain("Nhảy tới");
    expect(flat).toContain("Mến chào quý cô bác");
  });
});
