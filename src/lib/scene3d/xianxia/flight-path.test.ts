import { describe, expect, it } from "vitest";
import {
  MAX_PATH_MIX,
  createPathTrack,
  dragonSpine,
  flightPoint,
  type FlightPath,
  type PathMix,
  type PathMixEntry,
  type Vec3,
} from "@/lib/scene3d/xianxia/flight-path";

const PATH_A: FlightPath = { center: [0, 0, 0], radius: [10, 3, 8], speed: 6, seed: 1 };
const PATH_B: FlightPath = { center: [4, 1, -3], radius: [8, 2, 12], speed: 5, seed: 2 };
const PATH_C: FlightPath = { center: [-5, 2, 2], radius: [12, 3, 9], speed: 7, seed: 3 };
const PATH_D: FlightPath = { center: [2, -1, 6], radius: [9, 2, 10], speed: 4, seed: 4 };
const PATH_E: FlightPath = { center: [0, 3, -6], radius: [11, 4, 7], speed: 6, seed: 5 };

function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function entryWeights(mix: PathMix): number[] {
  return mix.map((entry) => entry.weight);
}

function weightOf(mix: PathMix, path: FlightPath): number {
  const entry = mix.find((candidate) => "path" in candidate && candidate.path === path);
  return entry ? entry.weight : 0;
}

function entryPoint(entry: PathMixEntry, tSec: number): Vec3 {
  if ("path" in entry) return flightPoint(entry.path, tSec);
  return mixPoint(entry.mix, tSec);
}

function mixPoint(mix: PathMix, tSec: number): Vec3 {
  const total: Vec3 = [0, 0, 0];
  for (const entry of mix) {
    const point = entryPoint(entry, tSec);
    for (let axis = 0; axis < 3; axis++) total[axis] += point[axis] * entry.weight;
  }
  return total;
}

function nestedWeightSum(mix: PathMix): number {
  return mix.reduce((sum, entry) => {
    if ("path" in entry) return sum + entry.weight;
    return sum + entry.weight * nestedWeightSum(entry.mix);
  }, 0);
}

describe("flightPoint", () => {
  it("tất định: cùng (path, t) cho cùng điểm", () => {
    expect(flightPoint(PATH_A, 3.7)).toEqual(flightPoint({ ...PATH_A }, 3.7));
  });

  it("dịch chuyển trong 1/60 s xấp xỉ speed/60", () => {
    for (const tSec of [0, 1.3, 7.9, 40]) {
      const step = distance(flightPoint(PATH_A, tSec), flightPoint(PATH_A, tSec + 1 / 60));
      expect(step).toBeGreaterThan((PATH_A.speed / 60) * 0.9);
      expect(step).toBeLessThan((PATH_A.speed / 60) * 1.1);
    }
  });
});

describe("createPathTrack", () => {
  it("chưa set: một đường trọng số 1", () => {
    const track = createPathTrack(PATH_A);
    const mix = track.sample(5);
    expect(mix).toHaveLength(1);
    expect(weightOf(mix, PATH_A)).toBe(1);
  });

  it("set(B, 1.2): A→B theo smoothstep, w_B tăng đơn điệu, hết blend còn [B]", () => {
    const track = createPathTrack(PATH_A);
    track.set(PATH_B, 1.2);
    const atStart = track.sample(10);
    expect(weightOf(atStart, PATH_A)).toBe(1);
    expect(weightOf(atStart, PATH_B)).toBe(0);
    let previous = 0;
    for (let tSec = 10; tSec <= 11.2; tSec += 0.1) {
      const mix = track.sample(tSec);
      const weightB = weightOf(mix, PATH_B);
      expect(weightB).toBeGreaterThanOrEqual(previous);
      expect(Math.abs(entryWeights(mix).reduce((a, b) => a + b, 0) - 1)).toBeLessThan(1e-9);
      previous = weightB;
    }
    const middle = createPathTrack(PATH_A);
    middle.set(PATH_B, 1.2);
    middle.sample(10);
    const weightMid = weightOf(middle.sample(10.6), PATH_B);
    expect(weightMid).toBeGreaterThan(0);
    expect(weightMid).toBeLessThan(1);
    const done = middle.sample(11.2);
    expect(done).toHaveLength(1);
    expect(weightOf(done, PATH_B)).toBe(1);
  });

  it("set giữa blend: A, B giữ trọng số, C = 0, rồi còn [C]", () => {
    const track = createPathTrack(PATH_A);
    track.set(PATH_B, 1.2);
    track.sample(10);
    const before = track.sample(10.6);
    track.set(PATH_C, 1.2);
    const after = track.sample(10.6);
    expect(weightOf(after, PATH_A)).toBeCloseTo(weightOf(before, PATH_A), 9);
    expect(weightOf(after, PATH_B)).toBeCloseTo(weightOf(before, PATH_B), 9);
    expect(weightOf(after, PATH_C)).toBe(0);
    expect(after.length).toBeLessThanOrEqual(MAX_PATH_MIX);
    const done = track.sample(11.8);
    expect(done).toHaveLength(1);
    expect(weightOf(done, PATH_C)).toBe(1);
  });

  it("set liên tiếp vượt MAX: vị trí không nhảy, ≤ 3 phần tử, tổng trọng số lồng = 1", () => {
    const track = createPathTrack(PATH_A);
    let tSec = 10;
    track.sample(tSec);
    for (const next of [PATH_B, PATH_C, PATH_D, PATH_E]) {
      const before = mixPoint(track.sample(tSec), tSec);
      track.set(next, 1.2);
      const mix = track.sample(tSec);
      expect(distance(before, mixPoint(mix, tSec))).toBeLessThan(1e-6);
      tSec += 0.2;
      const moved = track.sample(tSec);
      expect(moved.length).toBeLessThanOrEqual(MAX_PATH_MIX);
      expect(Math.abs(nestedWeightSum(moved) - 1)).toBeLessThan(1e-9);
    }
  });
});

describe("dragonSpine", () => {
  const SEGMENTS = 96;
  const SPACING = 0.35;

  it("đốt 0 là đầu, đốt kề cách spacing, thân không gãy khúc", () => {
    const spine = dragonSpine(PATH_A, 12.3, SEGMENTS, SPACING);
    expect(spine).toHaveLength(3 * SEGMENTS);
    const head = flightPoint(PATH_A, 12.3);
    expect(Math.hypot(spine[0] - head[0], spine[1] - head[1], spine[2] - head[2])).toBeLessThan(1e-6);
    for (let node = 0; node + 2 < SEGMENTS; node++) {
      const first = [0, 1, 2].map((axis) => spine[3 * node + axis] - spine[3 * (node + 1) + axis]);
      const second = [0, 1, 2].map((axis) => spine[3 * (node + 1) + axis] - spine[3 * (node + 2) + axis]);
      const lengthFirst = Math.hypot(first[0], first[1], first[2]);
      const lengthSecond = Math.hypot(second[0], second[1], second[2]);
      expect(Math.abs(lengthFirst / SPACING - 1)).toBeLessThan(0.05);
      const cosine = (first[0] * second[0] + first[1] * second[1] + first[2] * second[2]) / (lengthFirst * lengthSecond);
      expect(Math.acos(Math.min(1, cosine))).toBeLessThan((35 * Math.PI) / 180);
    }
  });

  it("tất định: cùng (path, t) cho mảng y hệt", () => {
    expect(dragonSpine(PATH_B, 4.4, 40, 0.5)).toEqual(dragonSpine(PATH_B, 4.4, 40, 0.5));
  });
});
