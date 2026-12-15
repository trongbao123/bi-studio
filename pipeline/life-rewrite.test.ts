import { describe, expect, it, vi } from "vitest";
import { rewriteLifeElderQueue } from "./life-elder-rewrite";
import { rewriteLifeStories, untouchedByRender } from "./life-rewrite";

vi.mock("./life-elder-rewrite", () => ({ rewriteLifeElderQueue: vi.fn(async () => ({ held: 1, rewritten: 0, errors: [] })) }));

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

describe("AC-5 legacy liferewrite shares the elder budget and immutable source flow", () => {
  it("routes forced IDs through the same scoped queue without clearing old source", async () => {
    await rewriteLifeStories(["!11", "12"]);
    expect(rewriteLifeElderQueue).toHaveBeenCalledWith({ videoIds: [11, 12] });
  });

  it("rejects invalid targets before acquiring queue slots", async () => {
    await expect(rewriteLifeStories(["!NaN"])).rejects.toThrow();
  });
});
