import { describe, expect, it } from "vitest";
import { REWRITING_ROLES, rewriteProgressOf } from "./rewrite-state";

const finished = { content: "Truyện đã viết", chapterStatus: "draft", writerBusy: false } as const;

describe("rewriteProgressOf — một nơi quyết định truyện viết lại đã xong chưa", () => {
  it("chương draft có nội dung và không lượt nào chạy → finished", () => {
    expect(rewriteProgressOf(finished)).toBe("finished");
  });

  it("có lượt viết/chấm đang chạy → running, kể cả khi chương đã draft", () => {
    expect(rewriteProgressOf({ ...finished, writerBusy: true })).toBe("running");
  });

  it("chương outline hoặc trống mà không lượt nào chạy (job bị huỷ) → stalled", () => {
    expect(rewriteProgressOf({ ...finished, chapterStatus: "outline" })).toBe("stalled");
    expect(rewriteProgressOf({ ...finished, content: " \n" })).toBe("stalled");
  });

  it("các vai tính là đang viết gồm writer, critic, script-editor, story-architect", () => {
    expect([...REWRITING_ROLES].sort()).toEqual(["critic", "script-editor", "story-architect", "writer"]);
  });
});
