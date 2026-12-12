import { describe, expect, it } from "vitest";
import { analyzeBodyAxis, toBodyCoordinates } from "@/lib/scene3d/xianxia/dragon-model-axis";
import { bendPoint, createSpineTable, writeSpineTable } from "@/lib/scene3d/xianxia/dragon-model-bend";
import type { Frames } from "@/lib/scene3d/xianxia/dragon-shape";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";

const SAMPLES = 64;
const SPACING = 0.4;
const VEC3 = 3;

function cross(left: Vec3, right: Vec3): Vec3 {
  return [left[1] * right[2] - left[2] * right[1], left[2] * right[0] - left[0] * right[2], left[0] * right[1] - left[1] * right[0]];
}

/** Xương sống phẳng (mặt xz) cong về +z với bán kính `radius` (0 = thẳng dọc +x), đốt 0 là đầu tại `head`. */
function buildSpine(head: Vec3, radius: number): { spine: Float64Array; frames: Frames } {
  const spine = new Float64Array(VEC3 * SAMPLES);
  const frames: Frames = { forward: new Float64Array(VEC3 * SAMPLES), up: new Float64Array(VEC3 * SAMPLES), side: new Float64Array(VEC3 * SAMPLES) };
  for (let node = 0; node < SAMPLES; node++) {
    const arc = node * SPACING;
    const angle = radius > 0 ? -arc / radius : 0;
    const point: Vec3 = radius > 0 ? [head[0] + radius * Math.sin(angle), head[1], head[2] + radius * (1 - Math.cos(angle))] : [head[0] - arc, head[1], head[2]];
    const forward: Vec3 = [Math.cos(angle), 0, Math.sin(angle)];
    const up: Vec3 = [0, 1, 0];
    spine.set(point, VEC3 * node);
    frames.forward.set(forward, VEC3 * node);
    frames.up.set(up, VEC3 * node);
    frames.side.set(cross(up, forward), VEC3 * node);
  }
  return { spine, frames };
}

const MODEL_LENGTH = (SAMPLES - 1) * SPACING;

function modelPoints(): Float32Array {
  const points: number[] = [];
  for (let step = 0; step <= 30; step++) {
    const along = -MODEL_LENGTH / 2 + (MODEL_LENGTH * step) / 30;
    points.push(along, 0.2 + 0.1 * Math.sin(step), 0.3 * Math.cos(step));
  }
  for (let index = 0; index < 20; index++) points.push(MODEL_LENGTH / 2 - 0.02 * index, 0.5, 0.1);
  return new Float32Array(points);
}

describe("bendPoint", () => {
  const original = modelPoints();
  const axis = analyzeBodyAxis(original);
  const baked = toBodyCoordinates(original, axis, (SAMPLES - 1) * SPACING / axis.length);

  it("xương sống thẳng: đỉnh sau uốn trùng vị trí gốc (sai số nhỏ)", () => {
    const headOnAxis: Vec3 = [axis.headProjection, axis.upCentre, -axis.sideCentre];
    const { spine, frames } = buildSpine(headOnAxis, 0);
    const table = createSpineTable(SAMPLES);
    writeSpineTable(table, spine, frames, { count: SAMPLES, spacing: SPACING });
    const out: Vec3 = [0, 0, 0];
    for (let vertex = 0; vertex < original.length / 3; vertex++) {
      bendPoint(table, [baked[3 * vertex], baked[3 * vertex + 1], baked[3 * vertex + 2]], out);
      for (let component = 0; component < 3; component++) expect(Math.abs(out[component] - original[3 * vertex + component])).toBeLessThan(1e-4);
    }
  });

  it("xương sống cong: khoảng cách hai đỉnh liền kề dọc thân giữ ±5%", () => {
    const { spine, frames } = buildSpine([0, 0, 0], 10);
    const table = createSpineTable(SAMPLES);
    writeSpineTable(table, spine, frames, { count: SAMPLES, spacing: SPACING });
    const from: Vec3 = [0, 0, 0];
    const to: Vec3 = [0, 0, 0];
    const step = 0.37;
    for (const offset of [0, 0.3, -0.3]) {
      for (let along = 0; along + step <= MODEL_LENGTH; along += step) {
        bendPoint(table, [along, 0, offset], from);
        bendPoint(table, [along + step, 0, offset], to);
        expect(Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) / step).toBeGreaterThan(0.95);
        expect(Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) / step).toBeLessThan(1.05);
      }
    }
  });

  it("đầu (d=0) nằm đúng nút 0 và mọi đỉnh sau đuôi bị kẹp vào nút cuối", () => {
    const { spine, frames } = buildSpine([1, 2, 3], 10);
    const table = createSpineTable(SAMPLES);
    writeSpineTable(table, spine, frames, { count: SAMPLES, spacing: SPACING });
    const out: Vec3 = [0, 0, 0];
    bendPoint(table, [0, 0, 0], out);
    expect(Math.hypot(out[0] - 1, out[1] - 2, out[2] - 3)).toBeLessThan(1e-4);
    bendPoint(table, [MODEL_LENGTH * 2, 0, 0], out);
    expect(Math.hypot(out[0] - spine[VEC3 * (SAMPLES - 1)], out[1] - spine[VEC3 * (SAMPLES - 1) + 1], out[2] - spine[VEC3 * (SAMPLES - 1) + 2])).toBeLessThan(1e-4);
  });
});
