import { Vector3, type InstancedMesh, type MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import { flightPoint } from "@/lib/scene3d/xianxia/flight-path";
import { FILM_QUALITY } from "@/lib/scene3d/xianxia/quality";
import { PARTICLE_BASE_KEY, visibleCount } from "@/lib/scene3d/xianxia/realms/particles";
import {
  BUBBLE_BOX,
  BUBBLE_COUNT,
  bubblePosition,
  createDriftTable,
  createFishPose,
  createJellyTable,
  createSchoolTable,
  createSeaLife,
  DAY_BIEN_SCHOOLS,
  FISH_PER_SCHOOL,
  FISH_SCHOOLS,
  fishPose,
  JELLY_BOX,
  JELLYFISH_COUNT,
  jellyPose,
  PLANKTON_BOX,
  PLANKTON_COUNT,
  SCHOOL_LAG_SEC,
  type DriftTable,
} from "@/lib/scene3d/xianxia/realms/sea-life";
import { withCaustics } from "@/lib/scene3d/xianxia/realms/reef";
import { BUBBLE_VERTEX } from "@/lib/scene3d/xianxia/shaders/sea-life.glsl";

const SEED = 9;
const MIN_OFFSET_GAP = 0.3;
const MIN_FISH_GAP = 0.25;
const SPREAD_SLACK = 0.4;
const HEADING_TOLERANCE_RAD = 0.3;
const HEADING_STEP_SEC = 0.02;
const SCHOOL_TIMES = [0, 3, 7.5];
const SAMPLE_FISH = [0, 1, 57, 150, FISH_PER_SCHOOL - 1];
const JELLY_PERIOD = { min: 2.5, max: 4 };
const JELLY_BOB_MAX = 1.5;
const JELLY_TIMES = Array.from({ length: 60 }, (_, step) => step * 0.37);
const BUBBLE_RISE = { min: 1.5, max: 3 };
const BUBBLE_STEP_SEC = 0.05;
const BUBBLE_SPAN_SEC = 40;
const BUBBLE_SAMPLE_INDEX = 7;
const HALF_DENSITY = 0.5;
const CAUSTIC_PROBE_SHADER = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: "#include <common>\n#include <begin_vertex>", fragmentShader: "#include <common>\n#include <emissivemap_fragment>" };

function insideBox(point: readonly number[], box: { min: readonly number[]; max: readonly number[] }): boolean {
  return point.every((value, axis) => value >= box.min[axis] && value <= box.max[axis]);
}

function angleBetween(first: readonly number[], second: readonly number[]): number {
  const dot = first[0] * second[0] + first[1] * second[1] + first[2] * second[2];
  return Math.acos(Math.max(-1, Math.min(1, dot)));
}

describe("hằng số theo brief", () => {
  it("số đàn, cá mỗi đàn, sứa, bong bóng, phù du, độ trễ", () => {
    expect([FISH_SCHOOLS, FISH_PER_SCHOOL, JELLYFISH_COUNT, BUBBLE_COUNT, PLANKTON_COUNT, SCHOOL_LAG_SEC]).toEqual([3, 300, 36, 200, 1500, 0.9]);
    expect(DAY_BIEN_SCHOOLS).toHaveLength(FISH_SCHOOLS);
  });
});

describe("createSchoolTable", () => {
  const [school] = DAY_BIEN_SCHOOLS;

  it("tất định và đủ phần tử mỗi mảng", () => {
    const first = createSchoolTable(school);
    expect(createSchoolTable(school)).toEqual(first);
    expect(first.offsets).toHaveLength(school.count * 3);
    for (const column of [first.lags, first.phases, first.rates]) expect(column).toHaveLength(school.count);
  });

  it("mọi cặp lệch cách nhau ≥ 0,3 và nằm trong elipxoit spread", () => {
    const { offsets } = createSchoolTable(school);
    for (let first = 0; first < school.count; first += 1) {
      const ellipsoid = [0, 1, 2].reduce((sum, axis) => sum + (offsets[first * 3 + axis] / school.spread[axis]) ** 2, 0);
      expect(ellipsoid).toBeLessThanOrEqual(1 + 1e-6);
      for (let second = first + 1; second < school.count; second += 1) {
        const gap = Math.hypot(offsets[first * 3] - offsets[second * 3], offsets[first * 3 + 1] - offsets[second * 3 + 1], offsets[first * 3 + 2] - offsets[second * 3 + 2]);
        expect(gap).toBeGreaterThanOrEqual(MIN_OFFSET_GAP);
      }
    }
  });

  it("độ trễ trong [0; SCHOOL_LAG_SEC]", () => {
    for (const lag of createSchoolTable(school).lags) {
      expect(lag).toBeGreaterThanOrEqual(0);
      expect(lag).toBeLessThanOrEqual(SCHOOL_LAG_SEC);
    }
  });
});

describe("fishPose", () => {
  it.each(DAY_BIEN_SCHOOLS.map((school, index) => [index, school] as const))("đàn %i: trả đúng out, tất định, bám đường bay, heading đơn vị sát vi phân", (_, school) => {
    const table = createSchoolTable(school);
    const out = createFishPose();
    const spread = Math.max(...school.spread);
    for (const t of SCHOOL_TIMES) {
      for (const index of SAMPLE_FISH) {
        const pose = fishPose(table, index, t, out);
        expect(pose).toBe(out);
        const leader = flightPoint(school.path, t - table.lags[index]);
        expect(Math.hypot(pose.position[0] - leader[0], pose.position[1] - leader[1], pose.position[2] - leader[2])).toBeLessThanOrEqual(spread + SPREAD_SLACK);
        expect(Math.hypot(...pose.heading)).toBeCloseTo(1, 5);
        const position = [...pose.position];
        const later = fishPose(table, index, t + HEADING_STEP_SEC, createFishPose()).position;
        const differential = new Vector3(later[0] - position[0], later[1] - position[1], later[2] - position[2]).normalize().toArray();
        expect(angleBetween(pose.heading, differential)).toBeLessThan(HEADING_TOLERANCE_RAD);
        expect(fishPose(table, index, t, createFishPose())).toEqual({ position, heading: [...pose.heading] });
      }
    }
  });

  it.each(DAY_BIEN_SCHOOLS.map((school, index) => [index, school] as const))("đàn %i: hai con cùng đàn không gần hơn 0,25 tại t ∈ {0; 3; 7,5}", (_, school) => {
    const table = createSchoolTable(school);
    const out = createFishPose();
    for (const t of SCHOOL_TIMES) {
      const positions = Array.from({ length: school.count }, (__, index) => [...fishPose(table, index, t, out).position]);
      for (let first = 0; first < school.count; first += 1) {
        for (let second = first + 1; second < school.count; second += 1) {
          const gap = Math.hypot(positions[first][0] - positions[second][0], positions[first][1] - positions[second][1], positions[first][2] - positions[second][2]);
          expect(gap).toBeGreaterThanOrEqual(MIN_FISH_GAP);
        }
      }
    }
  });
});

describe("jellyPose", () => {
  const table = createJellyTable(SEED);

  it("trả đúng out, trong JELLY_BOX, pulse ∈ [0,1], nhấp nhô ≤ 1,5", () => {
    const out = { position: [0, 0, 0] as [number, number, number], pulse: 0 };
    for (let index = 0; index < JELLYFISH_COUNT; index += 1) {
      for (const t of JELLY_TIMES) {
        const pose = jellyPose(table, index, t, out);
        expect(pose).toBe(out);
        expect(insideBox(pose.position, JELLY_BOX)).toBe(true);
        expect(pose.pulse).toBeGreaterThanOrEqual(0);
        expect(pose.pulse).toBeLessThanOrEqual(1);
        expect(Math.abs(pose.position[1] - table.anchors[index * 3 + 1])).toBeLessThanOrEqual(JELLY_BOB_MAX);
      }
    }
  });

  it("chu kỳ mỗi con trong 2,5–4 s và pulse lặp lại sau đúng một chu kỳ", () => {
    const out = { position: [0, 0, 0] as [number, number, number], pulse: 0 };
    for (let index = 0; index < JELLYFISH_COUNT; index += 1) {
      const period = table.periods[index];
      expect(period).toBeGreaterThanOrEqual(JELLY_PERIOD.min);
      expect(period).toBeLessThanOrEqual(JELLY_PERIOD.max);
      const now = jellyPose(table, index, 3.1, out).pulse;
      expect(jellyPose(table, index, 3.1 + period, out).pulse).toBeCloseTo(now, 6);
    }
  });

  it("tất định theo seed", () => {
    expect(createJellyTable(SEED)).toEqual(table);
    expect(createJellyTable(SEED + 1).anchors).not.toEqual(table.anchors);
  });
});

describe("bong bóng và phù du", () => {
  const bubbles = createDriftTable(SEED, BUBBLE_COUNT, BUBBLE_BOX, { speed: BUBBLE_RISE, sway: 0.35 });

  it("bubblePosition trả đúng out và luôn trong BUBBLE_BOX", () => {
    const out: [number, number, number] = [0, 0, 0];
    for (let index = 0; index < BUBBLE_COUNT; index += 1) {
      for (let step = 0; step < 30; step += 1) {
        expect(bubblePosition(bubbles, index, step * 1.7, out)).toBe(out);
        expect(insideBox(out, BUBBLE_BOX)).toBe(true);
      }
    }
  });

  it("trong một chu kỳ y tăng đơn điệu rồi về đáy hộp", () => {
    const out: [number, number, number] = [0, 0, 0];
    let previous = bubblePosition(bubbles, BUBBLE_SAMPLE_INDEX, 0, out)[1];
    let wraps = 0;
    for (let t = BUBBLE_STEP_SEC; t < BUBBLE_SPAN_SEC; t += BUBBLE_STEP_SEC) {
      const height = bubblePosition(bubbles, BUBBLE_SAMPLE_INDEX, t, out)[1];
      if (height < previous) {
        wraps += 1;
        expect(height - BUBBLE_BOX.min[1]).toBeLessThanOrEqual(BUBBLE_RISE.max * BUBBLE_STEP_SEC + 1e-6);
      }
      previous = height;
    }
    expect(wraps).toBeGreaterThanOrEqual(1);
  });

  it("createDriftTable tất định, đủ phần tử, tốc độ trong dải", () => {
    expect(createDriftTable(SEED, BUBBLE_COUNT, BUBBLE_BOX, { speed: BUBBLE_RISE, sway: 0.35 })).toEqual(bubbles);
    expect(bubbles.starts).toHaveLength(BUBBLE_COUNT * 3);
    for (const speed of bubbles.speeds) {
      expect(speed).toBeGreaterThanOrEqual(BUBBLE_RISE.min);
      expect(speed).toBeLessThanOrEqual(BUBBLE_RISE.max);
    }
  });

  it("thuộc tính instance của mesh bong bóng là đúng các mảng của DriftTable và shader dùng mod( cùng tên thuộc tính", () => {
    const mesh = createSeaLife({ seed: SEED, time: { value: 0 } }).group.getObjectByName("bubbles") as InstancedMesh;
    const attributes = mesh.geometry.attributes;
    const asTable: DriftTable = { starts: attributes.aStart.array as Float32Array, speeds: attributes.aSpeed.array as Float32Array, phases: attributes.aPhase.array as Float32Array };
    expect(asTable.starts).toHaveLength(BUBBLE_COUNT * 3);
    expect(asTable.speeds).toHaveLength(BUBBLE_COUNT);
    expect(asTable.phases).toHaveLength(BUBBLE_COUNT);
    for (let index = 0; index < BUBBLE_COUNT; index += 1) expect(insideBox([asTable.starts[index * 3], asTable.starts[index * 3 + 1], asTable.starts[index * 3 + 2]], BUBBLE_BOX)).toBe(true);
    for (const token of ["mod(", "aStart", "aSpeed", "aPhase"]) expect(BUBBLE_VERTEX).toContain(token);
  });

  it("phù du: bảng riêng, mọi điểm xuất phát trong PLANKTON_BOX", () => {
    const plankton = createDriftTable(SEED, PLANKTON_COUNT, PLANKTON_BOX, { speed: { min: 0.05, max: 0.2 }, sway: 0.5 });
    expect(plankton.starts).toHaveLength(PLANKTON_COUNT * 3);
    for (let index = 0; index < PLANKTON_COUNT; index += 1) expect(insideBox([plankton.starts[index * 3], plankton.starts[index * 3 + 1], plankton.starts[index * 3 + 2]], PLANKTON_BOX)).toBe(true);
  });
});

describe("createSeaLife", () => {
  it("bốn lớp, mỗi lớp markParticles với số gốc theo brief", () => {
    const { group } = createSeaLife({ seed: SEED, time: { value: 0 } });
    const baseOf = (name: string) => group.getObjectByName(name)!.userData[PARTICLE_BASE_KEY];
    expect(baseOf("fish")).toBe(FISH_SCHOOLS * FISH_PER_SCHOOL);
    expect(baseOf("jellyfish")).toBe(JELLYFISH_COUNT);
    expect(baseOf("bubbles")).toBe(BUBBLE_COUNT);
    expect(baseOf("plankton")).toBe(PLANKTON_COUNT);
  });

  it("setQuality(0,5): mọi lớp count = visibleCount(base, 0,5); mật độ 1 trả đủ", () => {
    const atmosphere = createSeaLife({ seed: SEED, time: { value: 0 } });
    const layers: InstancedMesh[] = [];
    atmosphere.group.traverse((node) => {
      if (node.userData[PARTICLE_BASE_KEY] !== undefined) layers.push(node as InstancedMesh);
    });
    expect(layers).toHaveLength(4);
    atmosphere.setQuality({ ...FILM_QUALITY, particleDensity: HALF_DENSITY });
    for (const layer of layers) expect(layer.count).toBe(visibleCount(layer.userData[PARTICLE_BASE_KEY] as number, HALF_DENSITY));
    atmosphere.setQuality(FILM_QUALITY);
    for (const layer of layers) expect(layer.count).toBe(layer.userData[PARTICLE_BASE_KEY]);
  });

  it("update(t) đặt uniform thời gian dùng chung bằng t và vừa dựng đã đặt cá ở t=0", () => {
    const time = { value: -1 };
    const atmosphere = createSeaLife({ seed: SEED, time });
    const fish = atmosphere.group.getObjectByName("fish") as InstancedMesh;
    expect(fish.instanceMatrix.array.slice(12, 15)).not.toEqual(new Float32Array(3));
    atmosphere.update(4.75);
    expect(time.value).toBe(4.75);
  });
});

describe("withCaustics", () => {
  it("chèn causticAt vào fragment và dùng đúng object time làm uTime", () => {
    const time = { value: 0 };
    const material = withCaustics({ color: "#ffffff" }, time) as MeshStandardMaterial;
    const shader = { ...CAUSTIC_PROBE_SHADER, uniforms: {} as Record<string, { value: unknown }> };
    material.onBeforeCompile(shader as never, undefined as never);
    expect(shader.fragmentShader).toContain("causticAt(");
    expect(shader.uniforms.uTime).toBe(time);
    expect(material.customProgramCacheKey()).toContain("caustics");
  });
});
