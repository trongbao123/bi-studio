import { createHash } from "node:crypto";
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

describe("tia sáng không kiểu: giữ nguyên như trước khi thêm RayStyle", () => {
  const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");
  const FROZEN = {
    vertex: "cecd0fcc49e67662f7f9925442e162b9b1c347bb9d6af55ff300f12f7aba8785",
    fragment: "59542e4721f60061e9c0c0e18a1f35060a3f2eebdb06ba9196d63888ebae69ef",
    positions: "cfdcd9ff3f78ade6e6a5e835542569ed7cbca6c5229edcf13006a3caf3764970",
    positionCount: 252,
    uniformKeys: ["uTime"],
  };
  const direction = new Vector3(0, 0.3, -0.9).normalize();

  it("shader, blending, transparent, khoá và giá trị uniform, hình học đúng như mốc chốt từ code cũ", () => {
    const rays = createMoonRays(direction, { value: 0 });
    const material = rays.material as ShaderMaterial;
    expect(sha256(material.vertexShader)).toBe(FROZEN.vertex);
    expect(sha256(material.fragmentShader)).toBe(FROZEN.fragment);
    expect(material.blending).toBe(AdditiveBlending);
    expect(material.transparent).toBe(true);
    expect(Object.keys(material.uniforms)).toEqual(FROZEN.uniformKeys);
    expect(material.uniforms.uTime.value).toBe(0);
    const positions = rays.geometry.getAttribute("position").array as Float32Array;
    expect(positions.length).toBe(FROZEN.positionCount);
    expect(sha256(Array.from(positions).join(","))).toBe(FROZEN.positions);
  });
});

describe("tia sáng có RayStyle", () => {
  const direction = new Vector3(0, 0.3, -0.9).normalize();
  const STYLE = { color: [1, 0.72, 0.4], spread: 0.12 } as const;
  const angularWidths = (rays: Mesh): number[] => {
    const positions = rays.geometry.getAttribute("position");
    return Array.from({ length: positions.count / 3 }, (_, ray) => {
      const left = Math.atan2(positions.getY(ray * 3 + 1), positions.getX(ray * 3 + 1));
      const right = Math.atan2(positions.getY(ray * 3 + 2), positions.getX(ray * 3 + 2));
      return Math.abs(Math.atan2(Math.sin(right - left), Math.cos(right - left)));
    });
  };

  it("đổi màu tia trong shader, giữ nguyên khoá uniform và cách vẽ cộng màu", () => {
    const base = createMoonRays(direction, { value: 0 }).material as ShaderMaterial;
    const styled = createMoonRays(direction, { value: 0 }, STYLE).material as ShaderMaterial;
    expect(styled.fragmentShader).not.toBe(base.fragmentShader);
    expect(styled.fragmentShader).toContain("vec3(1.0000, 0.7200, 0.4000)");
    expect(styled.fragmentShader).not.toContain("vec3(0.62, 0.74, 1.0)");
    expect(Object.keys(styled.uniforms)).toEqual(Object.keys(base.uniforms));
    expect(styled.blending).toBe(AdditiveBlending);
  });

  it("spread rộng hơn mở rộng góc mỗi tia, số tia không đổi", () => {
    const base = createMoonRays(direction, { value: 0 });
    const styled = createMoonRays(direction, { value: 0 }, STYLE);
    expect(angularWidths(styled).length).toBe(angularWidths(base).length);
    expect(Math.max(...angularWidths(styled))).toBeGreaterThan(Math.max(...angularWidths(base)) * 1.3);
  });
});
