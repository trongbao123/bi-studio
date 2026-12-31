import { describe, expect, it } from "vitest";
import { canRetry } from "./retry";

describe("canRetry", () => {
  it.each([
    ["1", "Vẽ hình", false, true],
    ["1", "Viết tiêu đề và mô tả", false, true],
    ["1", "Tự kiểm video", false, true],
    ["1", "Vẽ hình", true, false],
    ["2", "Vẽ hình", false, false],
    [undefined, "Vẽ hình", false, false],
    ["1", "Kiểm giọng", false, false],
    ["1", "Báo hỏng", false, false],
  ])("lượt %s, bước %s, bị huỷ %s → %s", (attempt, step, isCancelled, expected) => {
    expect(canRetry({ attempt, step, isCancelled })).toBe(expected);
  });
});
