import { describe, expect, it } from "vitest";
import {
  BODY_RADIUS,
  anchorToNode,
  bodyRadiusAt,
  FRONT_LEG_FRACTION,
  HIND_LEG_FRACTION,
  PECTORAL_FIN_FRACTION,
  TAIL_RADIUS_RATIO,
} from "@/lib/scene3d/xianxia/dragon-shape";
import { DRAGON_BODY_MAX_LEVEL, DRAGON_SCALE_FRAGMENT } from "@/lib/scene3d/xianxia/shaders/dragon-scales.glsl";
import { BLOOM_SETTINGS } from "@/lib/scene3d/xianxia/post-fx";

const PROFILE_STEPS = 100;

describe("hình dạng thân rồng", () => {
  it("bán kính thân giảm đơn điệu từ đầu (~1,0) về đuôi (~0,15)", () => {
    expect(bodyRadiusAt(0)).toBeCloseTo(BODY_RADIUS, 6);
    expect(bodyRadiusAt(1)).toBeCloseTo(BODY_RADIUS * TAIL_RADIUS_RATIO, 6);
    expect(TAIL_RADIUS_RATIO).toBeGreaterThan(0.1);
    expect(TAIL_RADIUS_RATIO).toBeLessThan(0.2);
    for (let step = 1; step <= PROFILE_STEPS; step++) {
      expect(bodyRadiusAt(step / PROFILE_STEPS)).toBeLessThan(bodyRadiusAt((step - 1) / PROFILE_STEPS));
    }
  });

  it("vây ngực ở ~25% thân, chân trước ngay sau vây, chân sau ~2/3 thân", () => {
    expect(PECTORAL_FIN_FRACTION).toBeGreaterThanOrEqual(0.22);
    expect(PECTORAL_FIN_FRACTION).toBeLessThanOrEqual(0.28);
    expect(FRONT_LEG_FRACTION).toBeGreaterThan(PECTORAL_FIN_FRACTION);
    expect(FRONT_LEG_FRACTION).toBeLessThan(0.4);
    expect(HIND_LEG_FRACTION).toBeGreaterThanOrEqual(0.6);
    expect(HIND_LEG_FRACTION).toBeLessThanOrEqual(0.72);
  });
});

describe("độ sáng thân so với bloom", () => {
  it("shader vảy kẹp màu thân ≤ DRAGON_BODY_MAX_LEVEL và ngưỡng bloom nằm trên mức đó", () => {
    expect(DRAGON_BODY_MAX_LEVEL).toBeLessThanOrEqual(0.9);
    expect(DRAGON_SCALE_FRAGMENT).toContain(`const float BODY_MAX_LEVEL = ${DRAGON_BODY_MAX_LEVEL.toFixed(2)};`);
    expect(DRAGON_SCALE_FRAGMENT).toContain("min(color, vec3(BODY_MAX_LEVEL))");
    expect(BLOOM_SETTINGS.threshold).toBeGreaterThan(DRAGON_BODY_MAX_LEVEL);
    expect(BLOOM_SETTINGS.strength).toBeLessThanOrEqual(0.5);
  });
});

describe("không cấp phát mỗi khung", () => {
  it("anchorToNode không dựng đối tượng/mảng literal mới trong thân hàm", () => {
    expect(anchorToNode.toString()).not.toMatch(/=\s*[{[]/);
  });
});
