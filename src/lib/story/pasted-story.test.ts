import { describe, expect, it } from "vitest";
import { parsePastedStory } from "./pasted-story";

describe("parsePastedStory", () => {
  it("AC-2 plain text keeps the story and normalizes line breaks", () => {
    const parsed = parsePastedStory("  Đoạn một.\r\n\r\nĐoạn hai.  ");

    expect(parsed).toEqual({ content: "Đoạn một.\n\nĐoạn hai." });
  });

  it("AC-2 JSON with content and title", () => {
    const parsed = parsePastedStory(JSON.stringify({ title: "Bánh Tét Nhà Má", content: "Truyện.\r\nDòng hai." }));

    expect(parsed).toEqual({ title: "Bánh Tét Nhà Má", content: "Truyện.\nDòng hai." });
  });

  it("AC-2 JSON fenced in a markdown code block, story field", () => {
    const parsed = parsePastedStory("Đây là kết quả:\n```json\n{\"story\": \"Nội dung truyện\"}\n```");

    expect(parsed).toEqual({ content: "Nội dung truyện" });
  });

  it("AC-2 blank title is ignored", () => {
    const parsed = parsePastedStory("{\"title\": \"  \", \"content\": \"Truyện\"}");

    expect(parsed).toEqual({ content: "Truyện" });
  });

  it("AC-3 broken JSON is rejected", () => {
    expect(() => parsePastedStory("{\"content\": \"Truyện\"")).toThrow("JSON");
  });

  it("AC-3 JSON without story text is rejected", () => {
    expect(() => parsePastedStory("{\"title\": \"Chỉ có tên\"}")).toThrow("content");
  });

  it("AC-3 empty paste is rejected", () => {
    expect(() => parsePastedStory("   \n ")).toThrow("trống");
  });
});
