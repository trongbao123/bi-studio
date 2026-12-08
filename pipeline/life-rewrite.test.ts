import { describe, expect, it } from "vitest";
import { untouchedByRender } from "./life-rewrite";

describe("untouchedByRender — chỉ viết lại truyện của video chưa dựng gì", () => {
  it("chưa có bước xong, chưa có tài sản → được viết lại", () => {
    expect(untouchedByRender({ progress: null, assets: null })).toBe(true);
    expect(untouchedByRender({ progress: { steps: { tts: { state: "running" } } }, assets: {} })).toBe(true);
  });
  it("đã có bước xong hoặc đã có ảnh/giọng → không viết lại (phí lượt vẽ/đọc)", () => {
    expect(untouchedByRender({ progress: { steps: { tts: { state: "done" } } }, assets: null })).toBe(false);
    expect(untouchedByRender({ progress: null, assets: { long: "x" } })).toBe(false);
  });
});
