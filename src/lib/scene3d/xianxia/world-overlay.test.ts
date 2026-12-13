import { Vector2, type Mesh, type ShaderMaterial } from "three";
import { describe, expect, it } from "vitest";
import { cloudAlpha, cloudDrift, createCloudNoiseData, createScreenOverlay } from "@/lib/scene3d/xianxia/world-overlay";

const FORWARD_STATION = { position: [0, 5, 30] as [number, number, number], target: [0, 5, -30] as [number, number, number], fov: 40 };
const moved = (delta: [number, number, number]) => ({ ...FORWARD_STATION, position: [delta[0], 5 + delta[1], 30 + delta[2]] as [number, number, number] });

describe("mây chuyển cảnh: thời gian trôi (8v fix)", () => {
  const uniformsOf = (overlay: ReturnType<typeof createScreenOverlay>) => ((overlay.mesh as Mesh).material as ShaderMaterial).uniforms;
  const flowOf = (overlay: ReturnType<typeof createScreenOverlay>) => (uniformsOf(overlay).uFlow.value as Vector2).clone();
  const fresh = () => {
    const overlay = createScreenOverlay({ name: "cloud", color: [0.6, 0.7, 0.9], cloud: true });
    overlay.setOpacity(0.5);
    return overlay;
  };

  it("đổi hướng giữa chừng thì offset vân liên tục (không nhảy)", () => {
    const overlay = fresh();
    overlay.setDrift(0.3, 0);
    overlay.setTime(100);
    overlay.setTime(100.1);
    const before = flowOf(overlay);
    overlay.setDrift(-0.3, 0.2);
    expect(flowOf(overlay).distanceTo(before)).toBe(0);
    overlay.setTime(100.2);
    expect(flowOf(overlay).distanceTo(before)).toBeLessThan(0.05);
  });

  it("t tuyệt đối 3600 vẫn cho uTime nhỏ và offset nhỏ", () => {
    const overlay = fresh();
    overlay.setTime(3599.9);
    overlay.setTime(3600);
    expect(uniformsOf(overlay).uTime.value as number).toBeLessThan(300);
    expect(flowOf(overlay).length()).toBeLessThan(50);
  });

  it("mây tắt (opacity 0) thì đặt lại thời gian trôi", () => {
    const overlay = fresh();
    overlay.setTime(10);
    overlay.setTime(10.2);
    expect(flowOf(overlay).length()).toBeGreaterThan(0);
    overlay.setOpacity(0);
    expect(flowOf(overlay).length()).toBe(0);
    expect(uniformsOf(overlay).uTime.value).toBe(0);
  });
});

describe("mây chuyển cảnh (8v)", () => {
  it("mây nhiều lớp noise, sáng mép theo trăng, trôi theo uDrift", () => {
    const overlay = createScreenOverlay({ name: "cloud", color: [0.6, 0.7, 0.9], cloud: true });
    const material = (overlay.mesh as Mesh).material as ShaderMaterial;
    expect(material.fragmentShader).toContain("cloudFbm");
    expect(material.fragmentShader).toContain("uRimColor");
    expect(material.uniforms.uDrift.value).toBeInstanceOf(Vector2);
    overlay.setDrift(0.3, -0.2);
    expect((material.uniforms.uDrift.value as Vector2).toArray()).toEqual([0.3, -0.2]);
  });

  it("bay lên thì mây trôi xuống màn hình, bay sang phải thì mây trôi sang trái", () => {
    const up = cloudDrift(FORWARD_STATION, moved([0, 50, 0]));
    expect(up[1]).toBeLessThan(-0.05);
    expect(Math.abs(up[0])).toBeLessThan(0.01);
    const right = cloudDrift(FORWARD_STATION, moved([40, 0, 0]));
    expect(right[0]).toBeLessThan(-0.05);
  });

  it("trạm trùng nhau thì không trôi, kết quả hữu hạn", () => {
    expect(cloudDrift(FORWARD_STATION, FORWARD_STATION)).toEqual([0, 0]);
  });
});

describe("AC-3 mây chuyển cảnh có khối", () => {
  it("nền noise mây tất định, phủ đủ dải giá trị và đổi theo vị trí", () => {
    const first = createCloudNoiseData(64);
    const second = createCloudNoiseData(64);
    expect(Array.from(first.slice(0, 64))).toEqual(Array.from(second.slice(0, 64)));
    const values = Array.from(first);
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(120);
  });

  it("ở đỉnh phủ độ đục vẫn đổi theo mật độ (không phẳng) nhưng đủ kín che chỗ đổi cõi", () => {
    const densities = [0, 0.2, 0.4, 0.6, 0.8, 1];
    for (const peak of [0.5, 0.8, 1]) {
      const alphas = densities.map((density) => cloudAlpha(peak, density));
      expect(Math.max(...alphas) - Math.min(...alphas), `opacity ${peak}`).toBeGreaterThan(0.06);
      expect(Math.min(...alphas), `opacity ${peak}`).toBeGreaterThan(0.8 * peak ** 2);
    }
    expect(cloudAlpha(0, 1)).toBeLessThan(0.05);
  });
});
