import { describe, expect, it } from "vitest";
import { postChainPlan, SMAA_MAX_PIXEL_RATIO } from "@/lib/scene3d/xianxia/post-fx";
import { FILM_QUALITY } from "@/lib/scene3d/xianxia/quality";

describe("kế hoạch chuỗi hậu kỳ", () => {
  it("pixelRatio 2 giữ bloomScale của chất lượng và không bật SMAA", () => {
    expect(postChainPlan({ ...FILM_QUALITY, bloomScale: 0.5 }, 2)).toEqual({ bloomScale: 0.5, smaa: false });
  });

  it("pixelRatio 1,5 đúng ngưỡng thì không bật SMAA", () => {
    expect(SMAA_MAX_PIXEL_RATIO).toBe(1.5);
    expect(postChainPlan(FILM_QUALITY, 1.5).smaa).toBe(false);
  });

  it("pixelRatio 1 bật SMAA", () => {
    expect(postChainPlan(FILM_QUALITY, 1).smaa).toBe(true);
  });

  it("postFx tắt thì không bloom, không SMAA dù pixelRatio thấp", () => {
    expect(postChainPlan({ ...FILM_QUALITY, postFx: false }, 1)).toEqual({ bloomScale: null, smaa: false });
  });
});
