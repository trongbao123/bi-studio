import { Vector2, type Mesh, type ShaderMaterial } from "three";
import { describe, expect, it } from "vitest";
import { createCloudNoiseData, sampleCloudNoise } from "@/lib/scene3d/xianxia/cloud-noise";
import { LAYERS, LIGHT_STEP, NOISE_SCALE, shadeCloud, type CloudSample } from "@/lib/scene3d/xianxia/cloud-shading";
import { cloudAlpha, cloudDrift, createScreenOverlay } from "@/lib/scene3d/xianxia/world-overlay";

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

const MIN_SWAP_ALPHA = 0.99;

describe("AC-3 mây chuyển cảnh có khối", () => {
  const densities = [0, 0.2, 0.4, 0.6, 0.8, 1];

  it("khi phủ dở độ đục đổi theo mật độ (không phẳng); ở đỉnh phủ kín hẳn", () => {
    for (const level of [0.6, 0.8]) {
      const alphas = densities.map((density) => cloudAlpha(level, density));
      expect(Math.max(...alphas) - Math.min(...alphas), `opacity ${level}`).toBeGreaterThan(0.06);
    }
    for (const density of densities) expect(cloudAlpha(1, density), `đỉnh phủ mật độ ${density}`).toBeGreaterThanOrEqual(MIN_SWAP_ALPHA);
  });

  it("mây thưa ở đầu chuyến bay: chỗ mật độ thấp trong suốt, chỗ dày đục", () => {
    expect(cloudAlpha(0.2, 0)).toBeLessThan(0.05);
    expect(cloudAlpha(0.2, 1)).toBeGreaterThan(0.9);
  });
});

describe("AC-3 mây ở đỉnh phủ lấy mẫu bằng chính hàm tô màu của shader (fix1)", () => {
  const NOISE = 128;
  const texels = createCloudNoiseData(NOISE);
  const GRID = { columns: 56, rows: 32 };
  const PEAKS = [0.95, 1] as const;
  const SPATIAL_LEVELS = [0.6, 0.8] as const;
  const MIN_LUMA_STDDEV = 0.03;
  const MIN_ALPHA_STDDEV = 0.015;
  const luma = (color: readonly number[]): number => 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2];

  function sampleAt(point: [number, number]): CloudSample {
    const layer = (name: keyof typeof LAYERS, lit: boolean): number => {
      const spec = LAYERS[name];
      const lift = lit ? spec.scale : 0;
      const u = (point[0] * spec.scale + spec.shift + LIGHT_STEP[0] * lift) * NOISE_SCALE;
      const v = (point[1] * spec.scale + spec.shift + LIGHT_STEP[1] * lift) * NOISE_SCALE;
      return sampleCloudNoise(texels, NOISE, u, v);
    };
    return { far: layer("far", false), mid: layer("mid", false), near: layer("near", false), litMid: layer("mid", true), litNear: layer("near", true) };
  }

  function grid(opacity: number): { lumas: number[]; alphas: number[] } {
    const lumas: number[] = [];
    const alphas: number[] = [];
    for (let row = 0; row < GRID.rows; row++) {
      for (let column = 0; column < GRID.columns; column++) {
        const point: [number, number] = [(column / GRID.columns - 0.5) * 1.78 * 2.4, (row / GRID.rows - 0.5) * 2.4];
        const shaded = shadeCloud(sampleAt(point), opacity);
        lumas.push(luma(shaded.color));
        alphas.push(shaded.alpha);
      }
    }
    return { lumas, alphas };
  }

  const stddev = (values: number[]): number => {
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
  };

  it("lưới >= 1000 điểm: độ sáng đổi rõ rệt, có cả điểm sáng mép lẫn lõi tối", () => {
    expect(GRID.columns * GRID.rows).toBeGreaterThanOrEqual(1000);
    for (const peak of PEAKS) {
      const { lumas } = grid(peak);
      const mean = lumas.reduce((sum, value) => sum + value, 0) / lumas.length;
      expect(stddev(lumas), `opacity ${peak}`).toBeGreaterThanOrEqual(MIN_LUMA_STDDEV);
      expect(Math.max(...lumas), `sáng mép ${peak}`).toBeGreaterThan(mean * 1.6);
      expect(Math.min(...lumas), `lõi tối ${peak}`).toBeLessThan(mean * 0.65);
    }
  });

  it("độ đục đổi theo vị trí khi đang phủ dở, và kín >= 0,99 ở khung đổi cõi (opacity >= 0,98)", () => {
    for (const level of SPATIAL_LEVELS) {
      const { alphas } = grid(level);
      expect(stddev(alphas), `opacity ${level}`).toBeGreaterThanOrEqual(MIN_ALPHA_STDDEV);
    }
    for (const swap of [0.98, 1]) expect(Math.min(...grid(swap).alphas), `opacity ${swap}`).toBeGreaterThanOrEqual(MIN_SWAP_ALPHA);
  });

  it("màu mây là tông đêm: trung bình tối, mép sáng không loá, lõi chàm-xám (xanh lam trội đỏ)", () => {
    for (const peak of PEAKS) {
      const { lumas } = grid(peak);
      expect(lumas.reduce((sum, value) => sum + value, 0) / lumas.length, `trung bình ${peak}`).toBeLessThan(0.3);
      expect(Math.max(...lumas), `mép ${peak}`).toBeLessThan(0.75);
    }
    const core = shadeCloud({ far: 0.7, mid: 0.7, near: 0.7, litMid: 0.7, litNear: 0.7 }, 1).color;
    expect(core[2]).toBeGreaterThan(core[0] * 1.4);
  });
});
