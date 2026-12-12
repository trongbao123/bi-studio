import { describe, expect, it } from "vitest";
import { chapterToolCommand } from "./chapter-commands";

describe("chapterToolCommand", () => {
  it("chấm lại kịch bản → doctorscore:<id chương>", () => {
    expect(chapterToolCommand({ tool: "doctorscore", chapterId: 38 })).toBe("doctorscore:38");
  });
  it("chạy thử Story Architect → architectdry:<id chương>", () => {
    expect(chapterToolCommand({ tool: "architectdry", chapterId: 7 })).toBe("architectdry:7");
  });
  it.each([0, -3, 1.5, Number.NaN])("id %s không hợp lệ → ném lỗi (id đi tiếp vào lệnh GitHub Actions)", (id) => {
    expect(() => chapterToolCommand({ tool: "doctorscore", chapterId: id })).toThrow("ID không hợp lệ");
  });
});
