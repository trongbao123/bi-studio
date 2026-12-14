import { describe, expect, it } from "vitest";
import { chapterNarration, effectiveCues } from "./narration";

describe("chapterNarration", () => {
  it("bỏ marker teaser/nối vô hình để giọng đọc và phụ đề không thấy", () => {
    expect(chapterNarration("\u2063Teaser.\n\n\u2064Nối.\n\nThân.")).toBe("Teaser.\n\nNối.\n\nThân.");
  });

  it("chỉ đọc nội dung chương — không đọc tên truyện/tên chương ở đầu", () => {
    expect(chapterNarration("  Câu thoại đầu tiên.  ")).toBe("Câu thoại đầu tiên.");
  });
});

describe("effectiveCues", () => {
  const cues = [{ start: 0, end: 2, text: "silencedetect" }];
  const aligned = [{ start: 0.3, end: 2.1, text: "whisperx" }];

  it("có alignedCues (không rỗng) → dùng alignedCues", () => {
    expect(effectiveCues(cues, aligned)).toBe(aligned);
  });

  it("alignedCues null (chưa chạy WhisperX / Kaggle không bật) → giữ cues cũ", () => {
    expect(effectiveCues(cues, null)).toBe(cues);
  });

  it("alignedCues rỗng (file có nhưng không có mốc nào) → giữ cues cũ, không dùng mảng rỗng", () => {
    expect(effectiveCues(cues, [])).toBe(cues);
  });
});
