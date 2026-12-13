import { describe, expect, it } from "vitest";
import { makeFanGeometry, mergeTubes, taperedTubeGeometry } from "@/lib/scene3d/xianxia/dragon-geometry";

const TUBE_POINTS: [number, number, number][] = [
  [0, 0, 0],
  [0, 1, 1],
  [0, 3, 1.5],
  [0, 5, 0],
];
const TUBE_SIDES = 8;

describe("taperedTubeGeometry", () => {
  it("đầu ống có bán kính r0, cuối ống r1, mọi đỉnh hữu hạn", () => {
    const geometry = taperedTubeGeometry({ points: TUBE_POINTS, radii: [0.4, 0.05], sides: TUBE_SIDES });
    const position = geometry.getAttribute("position");
    const first = [position.getX(0) - TUBE_POINTS[0][0], position.getY(0) - TUBE_POINTS[0][1], position.getZ(0) - TUBE_POINTS[0][2]];
    expect(Math.hypot(...first)).toBeCloseTo(0.4, 5);
    const lastIndex = position.count - 1;
    const last = [position.getX(lastIndex) - TUBE_POINTS[3][0], position.getY(lastIndex) - TUBE_POINTS[3][1], position.getZ(lastIndex) - TUBE_POINTS[3][2]];
    expect(Math.hypot(...last)).toBeCloseTo(0.05, 5);
    for (let index = 0; index < position.array.length; index++) expect(Number.isFinite(position.array[index])).toBe(true);
    expect(geometry.getAttribute("normal").count).toBe(position.count);
    geometry.dispose();
  });
});

describe("makeFanGeometry", () => {
  it("quạt có gân: uv.x chạy 0..ribs-1, mép ngoài lõm giữa hai gân, không vượt bán kính 1", () => {
    const ribs = 7;
    const geometry = makeFanGeometry({ ribs, spread: 1.4 });
    const position = geometry.getAttribute("position");
    const uv = geometry.getAttribute("uv");
    let maxU = 0;
    let maxRadius = 0;
    let ribTip = 0;
    let valleyTip = Infinity;
    for (let vertex = 0; vertex < position.count; vertex++) {
      const radius = Math.hypot(position.getX(vertex), position.getY(vertex));
      maxU = Math.max(maxU, uv.getX(vertex));
      maxRadius = Math.max(maxRadius, radius);
      if (uv.getY(vertex) !== 1) continue;
      const isRib = Math.abs(uv.getX(vertex) - Math.round(uv.getX(vertex))) < 1e-6;
      if (isRib) ribTip = Math.max(ribTip, radius);
      else valleyTip = Math.min(valleyTip, radius);
    }
    expect(maxU).toBeCloseTo(ribs - 1, 6);
    expect(maxRadius).toBeLessThanOrEqual(1 + 1e-6);
    expect(valleyTip).toBeLessThan(ribTip * 0.9);
    geometry.dispose();
  });
});

describe("kiểm tra đầu vào", () => {
  it("ống cần ≥ 2 bán kính và ≥ 2 điểm; quạt cần ≥ 2 gân; ghép rỗng ném lỗi rõ", () => {
    expect(() => taperedTubeGeometry({ points: TUBE_POINTS, radii: [0.4], sides: TUBE_SIDES })).toThrow(/radii/);
    expect(() => taperedTubeGeometry({ points: [[0, 0, 0]], radii: [0.4, 0.1], sides: TUBE_SIDES })).toThrow(/points/);
    expect(() => makeFanGeometry({ ribs: 1, spread: 1 })).toThrow(/ribs/);
    expect(() => mergeTubes([])).toThrow(/mergeTubes/);
  });
});
