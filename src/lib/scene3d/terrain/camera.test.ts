import { describe, expect, it } from "vitest";
import { arrowProgress, cameraPose, frameWhenArrowReaches, sceneScale, type CameraRig, type Vec3 } from "./camera";
import { frameCount } from "./config";
import { createHeightField, decodeTerrarium, fromScene, sceneFrameFor, tilesCovering, toScene, TILE_SIZE, tileKey } from "./heights";

const line = (from: Vec3, to: Vec3) => (t: number): Vec3 => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, z: from.z + (to.z - from.z) * t });
const rig = (mode: CameraRig["mode"], totalFrames = 225): CameraRig => ({
  mode,
  totalFrames,
  headAt: line({ x: 0, y: 1, z: 0 }, { x: 80, y: 1, z: -40 }),
  center: { x: 40, y: 1, z: -20 },
  span: 80,
});

describe("máy quay tất định", () => {
  it.each(["hold", "push", "pan"] as const)("%s: cùng khung → cùng tư thế", (mode) => {
    expect(cameraPose(rig(mode), 77)).toEqual(cameraPose(rig(mode), 77));
  });

  it("hold đứng yên mọi khung", () => {
    expect(cameraPose(rig("hold"), 0)).toEqual(cameraPose(rig("hold"), 200));
  });

  it("push lại gần dần tâm", () => {
    const dist = (f: number) => {
      const { position, target } = cameraPose(rig("push"), f);
      return Math.hypot(position.x - target.x, position.y - target.y, position.z - target.z);
    };
    expect(dist(224)).toBeLessThan(dist(0));
  });

  it("pan: đầu cảnh nhìn cảnh rộng, cuối cảnh nhìn theo đầu mũi tên", () => {
    const first = cameraPose(rig("pan"), 0);
    const last = cameraPose(rig("pan"), 224);
    expect(first.target).toEqual(rig("pan").headAt(0.4));
    expect(last.target.x).toBeGreaterThan(first.target.x);
  });
});

describe("tiến độ mũi tên", () => {
  it("0 trước khi mọc, 1 sau khi xong, tăng đơn điệu", () => {
    expect(arrowProgress(0, 225)).toBe(0);
    expect(arrowProgress(224, 225)).toBe(1);
    let prev = 0;
    for (let f = 0; f < 225; f++) {
      const p = arrowProgress(f, 225);
      expect(p).toBeGreaterThanOrEqual(prev);
      prev = p;
    }
  });

  it("frameWhenArrowReaches là nghịch đảo của arrowProgress", () => {
    for (const at of [0.25, 0.5, 0.9]) expect(arrowProgress(frameWhenArrowReaches(at, 225), 225)).toBeCloseTo(at, 3);
  });

  it("quy mô cảnh bị chặn hai đầu", () => {
    expect(sceneScale(1)).toBe(0.7);
    expect(sceneScale(10_000)).toBe(3);
  });
});

describe("số khung", () => {
  it("round(giây × fps), tối thiểu 1", () => {
    expect(frameCount({ seconds: 5, fps: 25 })).toBe(125);
    expect(frameCount({ seconds: 0.001, fps: 25 })).toBe(1);
  });
});

describe("độ cao Terrarium + Mercator", () => {
  it("giải mã: R·256 + G + B/256 − 32768", () => {
    expect(decodeTerrarium(128, 0, 0)).toBe(0);
    expect(decodeTerrarium(128, 10, 128)).toBeCloseTo(10.5);
    expect(decodeTerrarium(0, 0, 0)).toBe(-32768);
  });

  it("toScene ↔ fromScene khứ hồi", () => {
    const frame = sceneFrameFor({ w: 105, e: 107, s: 20, n: 21 });
    const { x, z } = toScene(frame, 105.9, 20.4);
    const back = fromScene(frame, x, z);
    expect(back.lon).toBeCloseTo(105.9);
    expect(back.lat).toBeCloseTo(20.4);
  });

  it("nội suy độ cao + âm → 0 + ô thiếu → 0", () => {
    const z = 4;
    const flat = new Float32Array(TILE_SIZE * TILE_SIZE).fill(120);
    const field = createHeightField(z, new Map([[tileKey({ z, x: 12, y: 7 }), flat]]));
    expect(field.heightAt(105.9, 21)).toBeCloseTo(120);
    expect(field.heightAt(-120, -60)).toBe(0);
    const sea = createHeightField(z, new Map([[tileKey({ z, x: 12, y: 7 }), new Float32Array(TILE_SIZE * TILE_SIZE).fill(-50)]]));
    expect(sea.heightAt(105.9, 21)).toBe(0);
  });

  it("tilesCovering phủ khung, ô nằm trong lưới", () => {
    const tiles = tilesCovering({ w: 105, e: 107, s: 20, n: 21.5 }, 10);
    expect(tiles.length).toBeGreaterThan(1);
    expect(tiles.every((t) => t.x >= 0 && t.y >= 0 && t.x < 1024 && t.y < 1024)).toBe(true);
  });
});
