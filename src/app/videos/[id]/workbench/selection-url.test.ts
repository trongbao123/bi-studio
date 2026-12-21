import { describe, expect, it } from "vitest";
import { parseSelection, sceneHref, selectionHref, selectionStartTime } from "./selection-url";

/** Ba đoạn, mỗi đoạn hai câu, câu đánh số liên tục. */
const SEGMENTS = [{ index: 0 }, { index: 1 }, { index: 2 }];
const CUES = [
  { index: 0, segmentIndex: 0 }, { index: 1, segmentIndex: 0 },
  { index: 2, segmentIndex: 1 }, { index: 3, segmentIndex: 1 },
  { index: 4, segmentIndex: 2 }, { index: 5, segmentIndex: 2 },
];

/** Chọn từ chuỗi query. */
function parse(query: string, segments = SEGMENTS, cues = CUES) {
  return parseSelection({ params: new URLSearchParams(query), segments, cues });
}

describe("parseSelection", () => {
  it("AC-13 không có tham số -> đoạn đầu và câu đầu của đoạn, câu chưa chọn rõ", () => {
    expect(parse("")).toEqual({ segmentIndex: 0, cueIndex: 0, isCueExplicit: false });
  });

  it("AC-13 seg và cue hợp lệ -> chọn đúng và đánh dấu câu chọn rõ", () => {
    expect(parse("seg=1&cue=3")).toEqual({ segmentIndex: 1, cueIndex: 3, isCueExplicit: true });
  });

  it("edge 7 seg không phải số nguyên không âm hoặc ngoài khoảng -> đoạn đầu", () => {
    for (const bad of ["abc", "-1", "1.5", "99", "", "1e2"]) {
      expect(parse(`seg=${bad}`).segmentIndex).toBe(0);
    }
  });

  it("edge 7 cue không thuộc đoạn đang chọn hoặc không phải số -> câu đầu của đoạn, không chọn rõ", () => {
    expect(parse("seg=2&cue=0")).toEqual({ segmentIndex: 2, cueIndex: 4, isCueExplicit: false });
    expect(parse("seg=2&cue=abc")).toEqual({ segmentIndex: 2, cueIndex: 4, isCueExplicit: false });
  });

  it("edge 3 đoạn không có câu -> không có cueIndex", () => {
    expect(parse("seg=2", SEGMENTS, CUES.slice(0, 4))).toEqual({ segmentIndex: 2, cueIndex: undefined, isCueExplicit: false });
  });

  it("AC-34 không có đoạn nào -> không chọn gì", () => {
    expect(parse("seg=1&cue=3", [], [])).toEqual({ segmentIndex: undefined, cueIndex: undefined, isCueExplicit: false });
  });
});

describe("đoạn mặc định khi URL không có seg (AC-22)", () => {
  it("không có seg -> đoạn đang dựng; seg hỏng -> đoạn đầu", () => {
    const withDefault = (query: string) => parseSelection({ params: new URLSearchParams(query), segments: SEGMENTS, cues: CUES, defaultSegment: 2 });

    expect(withDefault("").segmentIndex).toBe(2);
    expect(withDefault("seg=abc").segmentIndex).toBe(0);
    expect(withDefault("seg=1").segmentIndex).toBe(1);
  });
});

describe("selectionStartTime (AC-2, AC-13)", () => {
  const segments = [{ index: 0, start: 0 }, { index: 1, start: 10 }];
  const cues = [{ index: 7, start: 12.5 }];

  it("câu chọn rõ -> đầu câu; không thì đầu đoạn; không có đoạn -> 0", () => {
    expect(selectionStartTime({ selection: { segmentIndex: 1, cueIndex: 7, isCueExplicit: true }, segments, cues })).toBe(12.5);
    expect(selectionStartTime({ selection: { segmentIndex: 1, cueIndex: 7, isCueExplicit: false }, segments, cues })).toBe(10);
    expect(selectionStartTime({ selection: { segmentIndex: undefined, cueIndex: undefined, isCueExplicit: false }, segments, cues })).toBe(0);
  });
});

describe("selectionHref", () => {
  it("AC-13 giữ tham số khác, xoá scene, ghi seg và cue", () => {
    const href = selectionHref("/videos/12?asset=81&seg=1&scene=rain", { segmentIndex: 3, cueIndex: 40 });

    expect(href).toBe("/videos/12?asset=81&seg=3&cue=40");
  });

  it("chọn đoạn không kèm câu thì xoá cue cũ", () => {
    expect(selectionHref("/videos/12?seg=1&cue=3", { segmentIndex: 2 })).toBe("/videos/12?seg=2");
  });

  it("nhận URL tuyệt đối, trả đường dẫn tương đối và giữ hash", () => {
    expect(selectionHref("https://studio.test/videos/12?seg=1#lane", { segmentIndex: 2 })).toBe("/videos/12?seg=2#lane");
  });

  it("không có query ban đầu vẫn ghép đúng", () => {
    expect(selectionHref("/videos/12", { segmentIndex: 0, cueIndex: 0 })).toBe("/videos/12?seg=0&cue=0");
  });
});

describe("sceneHref", () => {
  it("đặt bộ lọc scene, giữ phần còn lại", () => {
    expect(sceneHref("/videos/12?seg=1", "rain")).toBe("/videos/12?seg=1&scene=rain");
    expect(sceneHref("/videos/12?seg=1&scene=night", "rain")).toBe("/videos/12?seg=1&scene=rain");
  });
});
