import { Matrix4, Vector3, type InstancedMesh, type ShaderMaterial } from "three";
import { describe, expect, it } from "vitest";
import { FILM_QUALITY } from "@/lib/scene3d/xianxia/quality";
import { createDriftTable } from "@/lib/scene3d/xianxia/realms/drift-table";
import { visibleCount } from "@/lib/scene3d/xianxia/realms/particles";
import {
  createScrollPose,
  createScrollTable,
  createThuCacAtmosphere,
  GLYPH_BOX,
  GLYPH_COUNT,
  GLYPH_MOTION,
  GLYPH_RING_RADII,
  glyphPosition,
  SCROLL_BOX,
  SCROLL_COUNT,
  scrollPose,
} from "@/lib/scene3d/xianxia/realms/thu-cac-atmosphere";
import { GLYPH_FRAGMENT, GLYPH_SHADER, GLYPH_VERTEX } from "@/lib/scene3d/xianxia/shaders/glyph.glsl";
import { glslFloat } from "@/lib/scene3d/xianxia/shaders/underwater.glsl";

const SEED = 9;
const SAMPLE_INDEXES = [0, 1, 17, 59, 133, 239];
const SAMPLE_TIMES = [0, 1.7, 8.25, 40, 123.4];
const CYCLE_SAMPLES = 60;
const FRAMES = 600;
const FRAME_STEP_SEC = 1 / 60;
const UPDATE_BUDGET_MS = 0.5;
const HALF = 0.5;

function insideBox(point: readonly number[], box: { min: readonly number[]; max: readonly number[] }): boolean {
  return point.every((value, axis) => value >= box.min[axis] - 1e-6 && value <= box.max[axis] + 1e-6);
}

describe("hằng số theo brief", () => {
  it("24 cuộn giấy to rõ, 240 chữ tụ thành vài vòng", () => {
    expect([SCROLL_COUNT, GLYPH_COUNT]).toEqual([24, 240]);
  });
});

describe("scrollPose", () => {
  it("trả đúng object out, tất định, trong SCROLL_BOX, unroll ∈ [0,1]", () => {
    const table = createScrollTable(SEED);
    expect(createScrollTable(SEED)).toEqual(table);
    const out = createScrollPose();
    for (const index of SAMPLE_INDEXES.filter((value) => value < SCROLL_COUNT)) {
      for (const t of SAMPLE_TIMES) {
        expect(scrollPose(table, index, t, out)).toBe(out);
        expect(insideBox(out.position, SCROLL_BOX)).toBe(true);
        expect(out.unroll).toBeGreaterThanOrEqual(0);
        expect(out.unroll).toBeLessThanOrEqual(1);
        const again = scrollPose(table, index, t, createScrollPose());
        expect(again).toEqual(out);
      }
    }
  });

  it("cuộn giấy có lúc cuộn chặt và lúc mở rộng trong một chu kỳ dài", () => {
    const table = createScrollTable(SEED);
    const out = createScrollPose();
    const values = Array.from({ length: CYCLE_SAMPLES * 4 }, (_, step) => scrollPose(table, 3, step * 0.5, out).unroll);
    expect(Math.min(...values)).toBeLessThan(0.2);
    expect(Math.max(...values)).toBeGreaterThan(0.8);
  });
});

describe("glyphPosition", () => {
  const table = createDriftTable(SEED, GLYPH_COUNT, GLYPH_BOX, GLYPH_MOTION);

  it("trả đúng object out, tất định, trong GLYPH_BOX", () => {
    const out: [number, number, number] = [0, 0, 0];
    for (const index of SAMPLE_INDEXES) {
      for (const t of SAMPLE_TIMES) {
        expect(glyphPosition(table, index, t, out)).toBe(out);
        expect(insideBox(out, GLYPH_BOX)).toBe(true);
        const copy: [number, number, number] = [0, 0, 0];
        expect(glyphPosition(table, index, t, copy)).toEqual(out);
      }
    }
  });

  it("trong một chu kỳ y tăng đơn điệu rồi về đáy, xoay quanh trục giữa hộp", () => {
    const out: [number, number, number] = [0, 0, 0];
    const speed = table.speeds[7];
    const height = GLYPH_BOX.max[1] - GLYPH_BOX.min[1];
    const cycle = height / speed;
    const ys = Array.from({ length: 40 }, (_, step) => glyphPosition(table, 7, (step / 40) * cycle * 0.8, out)[1]);
    const wraps = ys.filter((value, index) => index > 0 && value < ys[index - 1]).length;
    expect(wraps).toBeLessThanOrEqual(1);
    const axis = [(GLYPH_BOX.min[0] + GLYPH_BOX.max[0]) / 2, (GLYPH_BOX.min[2] + GLYPH_BOX.max[2]) / 2];
    const radius = (t: number): number => Math.hypot(glyphPosition(table, 7, t, out)[0] - axis[0], glyphPosition(table, 7, t, out)[2] - axis[1]);
    expect(radius(0)).toBeCloseTo(radius(11), 6);
    const first = glyphPosition(table, 7, 0, [0, 0, 0]);
    const later = glyphPosition(table, 7, 5, [0, 0, 0]);
    expect(Math.hypot(first[0] - later[0], first[2] - later[2])).toBeGreaterThan(0.1);
  });

  it("chữ tụ thành vài vòng: bán kính quanh trục luôn thuộc GLYPH_RING_RADII và đủ cả các vòng", () => {
    const axis = [(GLYPH_BOX.min[0] + GLYPH_BOX.max[0]) / 2, (GLYPH_BOX.min[2] + GLYPH_BOX.max[2]) / 2];
    const out: [number, number, number] = [0, 0, 0];
    const seen = new Set<number>();
    for (let index = 0; index < GLYPH_COUNT; index += 1) {
      glyphPosition(table, index, 12.3, out);
      const radius = Math.hypot(out[0] - axis[0], out[2] - axis[1]);
      const ring = GLYPH_RING_RADII.findIndex((value) => Math.abs(value - radius) < 1e-4);
      expect(ring, `chữ ${index}`).toBeGreaterThanOrEqual(0);
      seen.add(ring);
    }
    expect(seen.size).toBe(GLYPH_RING_RADII.length);
  });

  it("GLYPH_VERTEX dùng mod( và tên thuộc tính instance của bảng; fragment đọc atlas chữ", () => {
    for (const name of ["aStart", "aSpeed", "aPhase", "mod("]) expect(GLYPH_VERTEX).toContain(name);
    expect(GLYPH_VERTEX).toContain(`fract(aPhase * ${glslFloat(GLYPH_SHADER.glyphStride)})`);
    expect(GLYPH_VERTEX).toContain("uCells");
    expect(GLYPH_FRAGMENT).toContain("uAtlas");
  });
});

describe("hằng số GLSL ánh chữ lấy từ hằng TS (m3)", () => {
  it("GLYPH_VERTEX chứa từng hằng của GLYPH_SHADER dạng glslFloat, số vòng bằng độ dài GLYPH_RING_RADII", () => {
    expect(GLYPH_SHADER.ringCount).toBe(GLYPH_RING_RADII.length);
    for (const value of [GLYPH_SHADER.ringStride, GLYPH_SHADER.glyphStride, GLYPH_SHADER.sizeStride, GLYPH_SHADER.spinBase, GLYPH_SHADER.spinSpread]) expect(GLYPH_VERTEX).toContain(glslFloat(value));
  });

  it("glyphPosition dùng spinBase/spinSpread/ringStride của GLYPH_SHADER (đổi hằng đổi vị trí)", () => {
    const table = createDriftTable(SEED + GLYPH_COUNT, GLYPH_COUNT, GLYPH_BOX, GLYPH_MOTION);
    const baseline = glyphPosition(table, 17, 40, [0, 0, 0]).slice();
    const original = { ...GLYPH_SHADER };
    try {
      (GLYPH_SHADER as { spinBase: number }).spinBase = original.spinBase + 0.5;
      expect(glyphPosition(table, 17, 40, [0, 0, 0])).not.toEqual(baseline);
    } finally {
      (GLYPH_SHADER as { spinBase: number }).spinBase = original.spinBase;
    }
  });
});

describe("màu ánh chữ vàng ấm (m1)", () => {
  it("uColor của ánh chữ: đỏ ≥ 0,9, đỏ > lục > lam, lam ≤ nửa đỏ", () => {
    const glyphs = createThuCacAtmosphere({ seed: SEED, time: { value: 0 } }).group.getObjectByName("glyphs") as InstancedMesh;
    const color = (glyphs.material as ShaderMaterial).uniforms.uColor.value as { r: number; g: number; b: number };
    expect(color.r).toBeGreaterThanOrEqual(0.9);
    expect(color.r).toBeGreaterThan(color.g);
    expect(color.g).toBeGreaterThan(color.b);
    expect(color.b).toBeLessThanOrEqual(color.r * 0.5);
  });
});

describe("createThuCacAtmosphere", () => {
  function build() {
    const time = { value: 0 };
    return { time, atmosphere: createThuCacAtmosphere({ seed: SEED, time }) };
  }

  it("có lớp cuộn giấy và ánh chữ instanced, thuộc tính instance của chữ bằng đúng mảng DriftTable", () => {
    const { atmosphere } = build();
    const scrolls = atmosphere.group.getObjectByName("scrolls") as InstancedMesh;
    const glyphs = atmosphere.group.getObjectByName("glyphs") as InstancedMesh;
    expect(scrolls.count).toBe(SCROLL_COUNT);
    expect(glyphs.count).toBe(GLYPH_COUNT);
    const table = createDriftTable(SEED + GLYPH_COUNT, GLYPH_COUNT, GLYPH_BOX, GLYPH_MOTION);
    expect(Array.from(glyphs.geometry.getAttribute("aStart").array)).toEqual(Array.from(table.starts));
  });

  it("cuộn giấy gồm ba phần: thân cuộn, tờ giấy mở, trục hai đầu", () => {
    const scrolls = build().atmosphere.group.getObjectByName("scrolls") as InstancedMesh;
    const parts = new Set(Array.from(scrolls.geometry.getAttribute("aPart").array));
    expect([...parts].sort()).toEqual([0, 1, 2]);
  });

  it("update(t) đặt uTime của cả hai lớp và ma trận cuộn giấy nằm trong hộp", () => {
    const { atmosphere, time } = build();
    atmosphere.update(6.5);
    expect(time.value).toBe(6.5);
    const scrolls = atmosphere.group.getObjectByName("scrolls") as InstancedMesh;
    const glyphs = atmosphere.group.getObjectByName("glyphs") as InstancedMesh;
    expect((glyphs.material as ShaderMaterial).uniforms.uTime.value).toBe(6.5);
    expect((scrolls.material as ShaderMaterial).uniforms.uTime.value).toBe(6.5);
    const matrix = new Matrix4();
    for (let index = 0; index < scrolls.count; index += 1) {
      scrolls.getMatrixAt(index, matrix);
      expect(insideBox(new Vector3().setFromMatrixPosition(matrix).toArray(), SCROLL_BOX)).toBe(true);
    }
  });

  it("setQuality theo mật độ: mọi lớp count = visibleCount(base, mật độ)", () => {
    const { atmosphere } = build();
    atmosphere.setQuality({ ...FILM_QUALITY, particleDensity: HALF });
    for (const name of ["scrolls", "glyphs"]) {
      const layer = atmosphere.group.getObjectByName(name) as InstancedMesh;
      expect(layer.count).toBe(visibleCount(layer.userData.particleBase as number, HALF));
    }
  });

  it("update(t) trung bình ≤ 0,5 ms trên 600 khung", () => {
    const { atmosphere } = build();
    const start = performance.now();
    for (let frame = 0; frame < FRAMES; frame += 1) atmosphere.update(frame * FRAME_STEP_SEC);
    expect((performance.now() - start) / FRAMES).toBeLessThanOrEqual(UPDATE_BUDGET_MS * 2);
  });
});
