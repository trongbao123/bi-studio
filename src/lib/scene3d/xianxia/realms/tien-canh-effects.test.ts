import { AdditiveBlending, Box3, Color, PerspectiveCamera, Vector3, type Material, type Mesh, type ShaderMaterial, type WebGLRenderer } from "three";
import { describe, expect, it } from "vitest";
import { createLakeMist, createMoonRays } from "@/lib/scene3d/xianxia/realms/tien-canh-effects";
import { fogFactor, FOG_SETTINGS, MOON_DIRECTION, MOUNTAIN_RINGS, WATER_LEVEL } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";

const MIN_RAYS = 16;
const MIST_CEILING = 4;
const PAGODA_DISTANCE = 100;
const FAR_ISLAND_DISTANCE = 340;

const luminance = (hex: string): number => {
  const color = new Color(hex);
  return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
};

describe("sương mù khí quyển (8v)", () => {
  it("độ sương tăng đơn điệu theo khoảng cách, từ 0", () => {
    expect(fogFactor(0)).toBe(0);
    let previous = 0;
    for (let distance = 10; distance <= 400; distance += 10) {
      const factor = fogFactor(distance);
      expect(factor).toBeGreaterThan(previous);
      previous = factor;
    }
  });

  it("tháp chính gần như trong vắt, đảo xa nhạt hẳn vào màu trời", () => {
    expect(fogFactor(PAGODA_DISTANCE)).toBeLessThan(0.1);
    expect(fogFactor(FAR_ISLAND_DISTANCE)).toBeGreaterThan(0.35);
    expect(FOG_SETTINGS.density).toBeGreaterThan(0);
  });

  it("nhiều lớp núi, càng xa càng sáng và nhạt (haze và đỉnh)", () => {
    expect(MOUNTAIN_RINGS.length).toBeGreaterThanOrEqual(5);
    const sorted = [...MOUNTAIN_RINGS].sort((a, b) => a.radius - b.radius);
    sorted.slice(1).forEach((ring, index) => {
      expect(luminance(ring.haze)).toBeGreaterThan(luminance(sorted[index].haze));
      expect(luminance(ring.peak)).toBeGreaterThan(luminance(sorted[index].peak));
    });
  });
});

describe("sương sát hồ (8v)", () => {
  const time = { value: 0 };
  const mist = createLakeMist(time);

  it("là một tấm nằm sát mặt nước, trong suốt, không ghi độ sâu", () => {
    const box = new Box3().setFromObject(mist);
    expect(box.min.y).toBeGreaterThanOrEqual(WATER_LEVEL);
    expect(box.max.y).toBeLessThanOrEqual(WATER_LEVEL + MIST_CEILING);
    const material = (mist as Mesh).material as ShaderMaterial;
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.uniforms.uTime).toBe(time);
  });
});

describe("tia sáng từ trăng (8v)", () => {
  const rays = createMoonRays(new Vector3(...MOON_DIRECTION).normalize(), { value: 0 });

  it("nhiều tia, cộng màu", () => {
    expect(rays.geometry.getAttribute("position").count / 3).toBeGreaterThanOrEqual(MIN_RAYS);
    expect((rays.material as ShaderMaterial).blending).toBe(AdditiveBlending);
    expect((rays.material as ShaderMaterial).depthWrite).toBe(false);
    expect((rays.material as ShaderMaterial).depthTest).toBe(true);
  });

  it("bám theo camera theo hướng trăng, không thị sai", () => {
    const camera = new PerspectiveCamera();
    camera.position.set(30, 9, 4);
    rays.onBeforeRender({} as WebGLRenderer, rays as never, camera, rays.geometry, rays.material as Material, null as never);
    const offset = rays.position.clone().sub(camera.position).normalize();
    expect(offset.dot(new Vector3(...MOON_DIRECTION).normalize())).toBeGreaterThan(0.999);
  });
});
