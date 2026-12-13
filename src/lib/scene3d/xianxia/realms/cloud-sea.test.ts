import { Color, type Mesh, type ShaderMaterial } from "three";
import { describe, expect, it } from "vitest";
import { LAYER_KEY } from "@/lib/scene3d/xianxia/realms/particles";
import { CLOUD_SEA_FRAGMENT, CLOUD_SEA_VERTEX } from "@/lib/scene3d/xianxia/shaders/cloud-sea.glsl";
import { cloudLayersVisible, createCloudSea, type CloudSeaOptions } from "@/lib/scene3d/xianxia/realms/cloud-sea";

const OPTIONS: Omit<CloudSeaOptions, "time"> = { seed: 3, y: -40, size: 1200, layers: 3, layerGap: 5, top: [0.7, 0.75, 0.95], bottom: [0.18, 0.2, 0.4], sunDirection: [-0.3, 0.3, -0.9] };
const FULL = 1;
const HALF = 0.5;
const LOW = 0.1;

function build(time = { value: 0 }) {
  return { time, sea: createCloudSea({ ...OPTIONS, time }) };
}

describe("cloudLayersVisible", () => {
  it("= max(1, round(layers × mật độ))", () => {
    expect(cloudLayersVisible(3, FULL)).toBe(3);
    expect(cloudLayersVisible(3, HALF)).toBe(2);
    expect(cloudLayersVisible(3, LOW)).toBe(1);
    expect(cloudLayersVisible(3, 0)).toBe(1);
  });
});

describe("createCloudSea", () => {
  it("các lớp cách nhau layerGap, renderOrder tăng dần, mỗi lớp đánh dấu markLayer", () => {
    const { sea } = build();
    const layers = sea.group.children as Mesh[];
    expect(layers).toHaveLength(OPTIONS.layers);
    layers.forEach((layer, index) => {
      expect(layer.position.y).toBeCloseTo(OPTIONS.y + index * OPTIONS.layerGap, 6);
      expect(layer.userData[LAYER_KEY]).toBe(true);
      if (index > 0) expect(layer.renderOrder).toBeGreaterThan(layers[index - 1].renderOrder);
    });
  });

  it("mọi lớp dùng chung đúng object uniform thời gian của cõi", () => {
    const { sea, time } = build();
    for (const layer of sea.group.children as Mesh[]) expect((layer.material as ShaderMaterial).uniforms.uTime).toBe(time);
  });

  it("setDensity: lớp trên cùng ẩn trước, lớp còn lại mỏng đi, mật độ 1 trả về đủ", () => {
    const { sea } = build();
    const layers = sea.group.children as Mesh[];
    const strength = (layer: Mesh): number => (layer.material as ShaderMaterial).uniforms.uStrength.value as number;
    sea.setDensity(FULL);
    const full = layers.map(strength);
    sea.setDensity(HALF);
    expect(layers.map((layer) => layer.visible)).toEqual([true, true, false]);
    layers.forEach((layer, index) => expect(strength(layer)).toBeLessThan(full[index]));
    sea.setDensity(FULL);
    expect(layers.every((layer) => layer.visible)).toBe(true);
    expect(layers.map(strength)).toEqual(full);
  });

  it("vật liệu đọc uniform màu và hướng mặt trời đúng tuỳ chọn", () => {
    const { sea } = build();
    const uniforms = ((sea.group.children[0] as Mesh).material as ShaderMaterial).uniforms;
    expect((uniforms.uTop.value as Color).r).toBeCloseTo(OPTIONS.top[0], 5);
    expect((uniforms.uBottom.value as Color).b).toBeCloseTo(OPTIONS.bottom[2], 5);
    expect(uniforms.uSun.value.length()).toBeCloseTo(1, 5);
  });

  it("shader chặn trước pow bằng max(…, 0.0) và dùng đạo hàm màn hình cho pháp tuyến", () => {
    expect(CLOUD_SEA_FRAGMENT).toContain("dFdx(");
    expect(CLOUD_SEA_FRAGMENT).not.toMatch(/pow\(\s*(?!max\()/);
    expect(CLOUD_SEA_VERTEX).toContain("vWorld");
  });
});
