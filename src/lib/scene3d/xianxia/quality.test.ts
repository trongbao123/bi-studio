import { describe, expect, it } from "vitest";
import { FILM_QUALITY, STILL_PARTICLE_FACTOR, stillQuality } from "@/lib/scene3d/xianxia/quality";

describe("stillQuality", () => {
  it("ảnh tĩnh nhân mật độ hạt với 0,4 và giữ các núm khác", () => {
    const still = stillQuality(FILM_QUALITY);
    expect(still.particleDensity).toBe(0.4);
    expect(STILL_PARTICLE_FACTOR).toBe(0.4);
    expect(still).toEqual({ ...FILM_QUALITY, particleDensity: 0.4, still: true });
    expect(FILM_QUALITY.still).toBeUndefined();
  });
  it("FILM_QUALITY là bậc đầy đủ", () => {
    expect(FILM_QUALITY).toEqual({ postFx: true, particleDensity: 1, bloomScale: 0.5, actorDetail: 1 });
  });
});
