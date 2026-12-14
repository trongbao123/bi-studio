import { describe, expect, it } from "vitest";
import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";
import { resettableChapters, SYSTEM_MARK, systemSection, systemStyle, withSystemSection } from "./system";

describe("mục hệ thống trong bible", () => {
  it("withSystemSection chèn đúng một lần", () => {
    const once = withSystemSection("bible cũ");
    expect(once.startsWith("bible cũ")).toBe(true);
    expect(once).toContain(SYSTEM_MARK);
    expect(withSystemSection(once)).toBe(once);
  });
  it("mục hệ thống và giọng văn đọc từ kho, mục hệ thống nhận mốc làm biến", () => {
    expect(systemSection()).toBe(`[${StoryPromptKey.XianxiaSystemSection}] ${SYSTEM_MARK}`);
    expect(systemStyle()).toBe(`[${StoryPromptKey.XianxiaSystemStyle}]`);
  });
});

describe("resettableChapters", () => {
  it("chỉ lấy chương đã viết, chưa có video, sau chương có video cuối", () => {
    const list = [17, 18, 19, 20, 21].map((n) => ({ id: n, number: n, status: n === 21 ? "outline" : "draft" }));
    expect(resettableChapters(list, new Set([17, 18])).map((c) => c.number)).toEqual([19, 20]);
  });
  it("chương chưa video nằm TRƯỚC chương có video thì giữ", () => {
    const list = [
      { id: 1, number: 1, status: "draft" },
      { id: 2, number: 2, status: "approved" },
    ];
    expect(resettableChapters(list, new Set([2]))).toEqual([]);
  });
});
