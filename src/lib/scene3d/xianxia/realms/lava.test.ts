import { InstancedMesh, Mesh, type ShaderMaterial } from "three";
import { describe, expect, it } from "vitest";
import { FILM_QUALITY } from "@/lib/scene3d/xianxia/quality";
import { createDriftTable } from "@/lib/scene3d/xianxia/realms/drift-table";
import { createEmberPose, createEmbers, createLavaSea, EMBER_BOX, EMBER_COUNT, EMBER_MOTION, emberPose, LAVA_SETTINGS, SMOKE_BOX, SMOKE_PUFFS } from "@/lib/scene3d/xianxia/realms/lava";
import { PARTICLE_BASE_KEY, visibleCount } from "@/lib/scene3d/xianxia/realms/particles";

const SEED = 5;
const SAMPLE_TIMES = [0, 1.7, 6, 33.3, 120];
const LIFE_STEP_SEC = 0.05;
const MARGIN = 1e-4;
const HALF_DENSITY = 0.5;
const LAVA_SIZE = 800;

describe("hằng số dung nham", () => {
  it("LAVA_SETTINGS dương, EMBER_COUNT = 1200, SMOKE_PUFFS = 40", () => {
    for (const value of Object.values(LAVA_SETTINGS)) expect(value).toBeGreaterThan(0);
    expect(EMBER_COUNT).toBe(1200);
    expect(SMOKE_PUFFS).toBe(40);
  });
});

describe("emberPose", () => {
  const table = createDriftTable(SEED, EMBER_COUNT, EMBER_BOX, EMBER_MOTION);

  it("createEmberPose trả tư thế rỗng; emberPose trả đúng đối tượng out", () => {
    const out = createEmberPose();
    expect(out.life).toBe(0);
    expect(emberPose(table, 3, 2, out)).toBe(out);
  });

  it("tất định: cùng bảng, chỉ số, t cho cùng kết quả, kể cả t chạy lùi", () => {
    const first = createEmberPose();
    const second = createEmberPose();
    for (const tSec of SAMPLE_TIMES) {
      emberPose(table, 17, tSec, first);
      emberPose(table, 17, 90, second);
      emberPose(table, 17, tSec, second);
      expect(second).toEqual(first);
    }
  });

  it("vị trí trong EMBER_BOX và life ∈ [0,1] với mọi hạt, mọi t mẫu", () => {
    const out = createEmberPose();
    for (const tSec of SAMPLE_TIMES) {
      for (let index = 0; index < EMBER_COUNT; index += 1) {
        emberPose(table, index, tSec, out);
        for (let axis = 0; axis < 3; axis += 1) {
          expect(out.position[axis]).toBeGreaterThanOrEqual(EMBER_BOX.min[axis] - MARGIN);
          expect(out.position[axis]).toBeLessThanOrEqual(EMBER_BOX.max[axis] + MARGIN);
        }
        expect(out.life).toBeGreaterThanOrEqual(0);
        expect(out.life).toBeLessThanOrEqual(1);
      }
    }
  });

  it("trong một đời (life tăng) thì y tăng", () => {
    const before = createEmberPose();
    const after = createEmberPose();
    let compared = 0;
    for (let index = 0; index < EMBER_COUNT; index += 1) {
      emberPose(table, index, 10, before);
      emberPose(table, index, 10 + LIFE_STEP_SEC, after);
      if (after.life <= before.life) continue;
      compared += 1;
      expect(after.position[1]).toBeGreaterThan(before.position[1]);
    }
    expect(compared).toBeGreaterThan(EMBER_COUNT / 2);
  });
});

describe("createLavaSea", () => {
  it("mặt phẳng ngang tên lava dùng chung uniform thời gian và cài đặt dung nham", () => {
    const time = { value: 0 };
    const sea = createLavaSea({ size: LAVA_SIZE, time });
    const material = (sea as Mesh).material as ShaderMaterial;
    expect(sea.name).toBe("lava");
    expect(material.uniforms.uTime).toBe(time);
    expect(material.uniforms.uCellScale.value).toBe(LAVA_SETTINGS.cellScale);
    expect(sea.geometry.boundingBox ?? (sea.geometry.computeBoundingBox(), sea.geometry.boundingBox)).not.toBeNull();
  });
});

describe("createEmbers", () => {
  it("than hồng và khói là InstancedMesh đánh dấu hạt, số hiện theo particleDensity", () => {
    const embers = createEmbers({ seed: SEED, time: { value: 0 } });
    const coals = embers.group.getObjectByName("embers") as InstancedMesh;
    const smoke = embers.group.getObjectByName("smoke") as InstancedMesh;
    expect(coals.count).toBe(EMBER_COUNT);
    expect(smoke.count).toBe(SMOKE_PUFFS);
    expect(coals.userData[PARTICLE_BASE_KEY]).toBe(EMBER_COUNT);
    embers.setQuality({ ...FILM_QUALITY, particleDensity: HALF_DENSITY });
    expect(coals.count).toBe(visibleCount(EMBER_COUNT, HALF_DENSITY));
    expect(smoke.count).toBe(visibleCount(SMOKE_PUFFS, HALF_DENSITY));
  });

  it("update đặt uniform thời gian dùng chung bằng t", () => {
    const time = { value: 0 };
    const embers = createEmbers({ seed: SEED, time });
    embers.update(12.5);
    expect(time.value).toBe(12.5);
  });

  it("SMOKE_BOX nằm trên mặt dung nham", () => {
    expect(SMOKE_BOX.min[1]).toBeGreaterThanOrEqual(0);
  });
});
