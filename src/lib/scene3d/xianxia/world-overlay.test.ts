import { Vector2, type Mesh, type ShaderMaterial } from "three";
import { describe, expect, it } from "vitest";
import { cloudDrift, createScreenOverlay } from "@/lib/scene3d/xianxia/world-overlay";

const FORWARD_STATION = { position: [0, 5, 30] as [number, number, number], target: [0, 5, -30] as [number, number, number], fov: 40 };
const moved = (delta: [number, number, number]) => ({ ...FORWARD_STATION, position: [delta[0], 5 + delta[1], 30 + delta[2]] as [number, number, number] });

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
