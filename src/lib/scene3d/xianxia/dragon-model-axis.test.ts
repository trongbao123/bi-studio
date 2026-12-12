import { describe, expect, it } from "vitest";
import { analyzeBodyAxis, toBodyCoordinates, toBodyNormals } from "@/lib/scene3d/xianxia/dragon-model-axis";

const BODY_LENGTH = 12;
const TARGET_LENGTH = 24;
const HEAD_CLUSTER = 40;

/** Mesh giả: thân thưa dọc `axis` từ -6 đến 6, đầu nhiều đỉnh dày ở phía `headSide`. */
function fakeBody(axis: 0 | 1 | 2, headSide: 1 | -1): Float32Array {
  const points: number[] = [];
  const place = (along: number, side: number, rise: number): void => {
    const point = [side, rise, side];
    point[axis] = along;
    if (axis === 1) point[2] = side;
    points.push(...point);
  };
  for (let step = 0; step <= 24; step++) place(-BODY_LENGTH / 2 + (BODY_LENGTH * step) / 24, 0.3 * (step % 2 ? 1 : -1), 0.4);
  for (let index = 0; index < HEAD_CLUSTER; index++) place(headSide * (BODY_LENGTH / 2 - 0.5 * (index / HEAD_CLUSTER)), 0.5, 0.9);
  return new Float32Array(points);
}

describe("analyzeBodyAxis", () => {
  it.each([
    { axis: 0 as const, headSide: 1 as const, expected: [1, 0, 0] },
    { axis: 0 as const, headSide: -1 as const, expected: [-1, 0, 0] },
    { axis: 2 as const, headSide: 1 as const, expected: [0, 0, 1] },
    { axis: 1 as const, headSide: -1 as const, expected: [0, -1, 0] },
  ])("trục $axis, đầu phía $headSide: hướng đầu $expected, dài đúng", ({ axis, headSide, expected }) => {
    const found = analyzeBodyAxis(fakeBody(axis, headSide));
    expect(found.forward).toEqual(expected);
    expect(found.length).toBeCloseTo(BODY_LENGTH, 5);
  });

  it("hệ trục thuận: side = up × forward, ba trục trực chuẩn", () => {
    const { forward, up, side } = analyzeBodyAxis(fakeBody(0, 1));
    expect(forward).toEqual([1, 0, 0]);
    expect(up).toEqual([0, 1, 0]);
    expect(side).toEqual([0, 0, -1]);
  });
});

describe("toBodyCoordinates", () => {
  const positions = fakeBody(0, 1);
  const axis = analyzeBodyAxis(positions);
  const baked = toBodyCoordinates(positions, axis, TARGET_LENGTH / axis.length);

  it("đỉnh đầu có s=0, đuôi s=1, mọi đỉnh trong [0,1]", () => {
    let minAlong = Infinity;
    let maxAlong = -Infinity;
    for (let vertex = 0; vertex < baked.length / 3; vertex++) {
      minAlong = Math.min(minAlong, baked[3 * vertex]);
      maxAlong = Math.max(maxAlong, baked[3 * vertex]);
    }
    expect(minAlong / TARGET_LENGTH).toBeCloseTo(0, 6);
    expect(maxAlong / TARGET_LENGTH).toBeCloseTo(1, 6);
  });

  it("s đơn điệu theo toạ độ gốc dọc thân", () => {
    const order = Array.from({ length: positions.length / 3 }, (_, vertex) => vertex).sort((left, right) => positions[3 * right] - positions[3 * left]);
    for (let rank = 1; rank < order.length; rank++) expect(baked[3 * order[rank]]).toBeGreaterThanOrEqual(baked[3 * order[rank - 1]] - 1e-6);
  });

  it("toạ độ ngang tâm về 0: trung vị chiều lên ≈ 0 ở giữa thân", () => {
    const middleRises: number[] = [];
    for (let vertex = 0; vertex < baked.length / 3; vertex++) {
      const along = baked[3 * vertex] / TARGET_LENGTH;
      if (along > 0.35 && along < 0.65) middleRises.push(baked[3 * vertex + 2]);
    }
    const sorted = middleRises.sort((left, right) => left - right);
    expect(Math.abs(sorted[Math.floor(sorted.length / 2)])).toBeLessThan(1e-6);
  });
});

describe("toBodyNormals", () => {
  it("pháp tuyến hướng về đuôi có thành phần dọc thân dương, hướng lên có thành phần b dương", () => {
    const axis = analyzeBodyAxis(fakeBody(0, 1));
    const baked = toBodyNormals(new Float32Array([-1, 0, 0, 0, 1, 0]), axis);
    expect(Array.from(baked)).toEqual([1, 0, 0, 0, 0, 1]);
  });
});
