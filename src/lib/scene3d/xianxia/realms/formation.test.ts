import { InstancedMesh, Mesh, type ShaderMaterial } from "three";
import { describe, expect, it, vi } from "vitest";
import { FILM_QUALITY } from "@/lib/scene3d/xianxia/quality";
import { createFormation, FORMATION_NODE_COUNT, FORMATION_RINGS, formationAngle, SIGIL_BOX, SIGIL_COUNT, sigilPosition } from "@/lib/scene3d/xianxia/realms/formation";
import { createDriftTable } from "@/lib/scene3d/xianxia/realms/drift-table";
import { markParticles, visibleCount } from "@/lib/scene3d/xianxia/realms/particles";
import { getRuneAtlas, RUNE_ATLAS } from "@/lib/scene3d/xianxia/realms/rune-atlas";
import { isShared, releaseSharedAssets, resetSharedAssetsForTest, retainSharedAssets } from "@/lib/scene3d/xianxia/realms/shared-assets";
import { FORMATION_FRAGMENT, SIGIL_FRAGMENT, SIGIL_SHADER, SIGIL_VERTEX } from "@/lib/scene3d/xianxia/shaders/formation.glsl";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";

const SEED = 5;
const MAX_SPEED = 0.12;
const ANGLE_TOLERANCE = 1e-9;
const SIGIL_SAMPLE_TIMES = [0, 1.7, 6, 33.3, 120];
const MARGIN = 1e-4;
const HALF_DENSITY = 0.5;
const EXPECTED_RINGS = 4;

function build() {
  const time = { value: 0 };
  return { time, formation: createFormation({ seed: SEED, time }) };
}

function ringMesh(group: ReturnType<typeof build>["formation"]["group"], index: number): Mesh {
  return group.getObjectByName(`formation-ring-${index}`) as Mesh;
}

describe("FORMATION_RINGS", () => {
  it("có 4 vòng, bán kính tăng dần, vòng kề nhau quay ngược chiều, |speed| ≤ 0,12 rad/s", () => {
    expect(FORMATION_RINGS).toHaveLength(EXPECTED_RINGS);
    FORMATION_RINGS.forEach((ring, index) => {
      expect(Math.abs(ring.speed)).toBeLessThanOrEqual(MAX_SPEED);
      expect(Math.abs(ring.speed)).toBeGreaterThan(0);
      if (index === 0) return;
      expect(ring.radius).toBeGreaterThan(FORMATION_RINGS[index - 1].radius);
      expect(Math.sign(ring.speed)).toBe(-Math.sign(FORMATION_RINGS[index - 1].speed));
    });
  });

  it("các dải vòng không chồng nhau (mép ngoài vòng trong < mép trong vòng ngoài)", () => {
    FORMATION_RINGS.slice(1).forEach((ring, index) => {
      const inner = FORMATION_RINGS[index];
      expect(inner.radius + inner.width / 2).toBeLessThan(ring.radius - ring.width / 2);
    });
  });

  it("formationAngle = speed · t", () => {
    for (const ring of FORMATION_RINGS) expect(formationAngle(ring, 7.5)).toBeCloseTo(ring.speed * 7.5, 12);
  });
});

describe("createFormation", () => {
  it("sau update(t) góc xoay mesh vòng k bằng formationAngle(ring_k, t) (±1e-9), kể cả t chạy lùi", () => {
    const { formation } = build();
    for (const tSec of [0, 4.2, 91.7, 3]) {
      formation.update(tSec);
      FORMATION_RINGS.forEach((ring, index) => expect(Math.abs(ringMesh(formation.group, index).rotation.y - formationAngle(ring, tSec))).toBeLessThan(ANGLE_TOLERANCE));
    }
  });

  it("nhóm vòng tên formation (vật cản của đường bay); vòng đọc chữ từ atlas phù văn dùng chung và atlas khớp RUNE_ATLAS", () => {
    const { formation } = build();
    expect(formation.group.getObjectByName("formation")).toBeDefined();
    expect(formation.group.name).toBe("formation-atmosphere");
    for (let index = 0; index < EXPECTED_RINGS; index += 1) {
      const material = ringMesh(formation.group, index).material as ShaderMaterial;
      expect(material.uniforms.uAtlas.value).toBe(getRuneAtlas());
      expect(material.uniforms.uCells.value).toBe(RUNE_ATLAS.cells);
    }
    expect(FORMATION_FRAGMENT).toContain("uAtlas");
  });

  it("cột sáng: một cột ở mỗi nút cộng một cột giữa trận", () => {
    const { formation } = build();
    const pillars = formation.group.getObjectByName("formation-pillars") as InstancedMesh;
    expect(pillars.count).toBe(FORMATION_NODE_COUNT + 1);
  });

  it("ấn phù văn là InstancedMesh SIGIL_COUNT hạt, hiện theo particleDensity", () => {
    const { formation } = build();
    const sigils = formation.group.getObjectByName("sigils") as InstancedMesh;
    expect(SIGIL_COUNT).toBe(24);
    expect(sigils.isInstancedMesh).toBe(true);
    expect(sigils.count).toBe(SIGIL_COUNT);
    formation.setQuality({ ...FILM_QUALITY, particleDensity: HALF_DENSITY });
    expect(sigils.count).toBe(visibleCount(SIGIL_COUNT, HALF_DENSITY));
  });

  it("dispose formation KHÔNG dispose atlas dùng chung; releaseSharedAssets dispose nó đúng 1 lần", () => {
    resetSharedAssetsForTest();
    retainSharedAssets();
    const atlas = getRuneAtlas();
    const spy = vi.spyOn(atlas, "dispose");
    const { formation } = build();
    formation.dispose();
    expect(isShared(atlas)).toBe(true);
    expect(spy).not.toHaveBeenCalled();
    releaseSharedAssets();
    expect(spy).toHaveBeenCalledTimes(1);
    resetSharedAssetsForTest();
  });
});

describe("sigilPosition (CPU song sinh của SIGIL_VERTEX)", () => {
  const table = createDriftTable(SEED + SIGIL_COUNT, SIGIL_COUNT, SIGIL_BOX);

  it("trả đúng đối tượng out, tất định, luôn trong SIGIL_BOX", () => {
    const out: Vec3 = [0, 0, 0];
    for (let index = 0; index < SIGIL_COUNT; index += 1) {
      for (const tSec of SIGIL_SAMPLE_TIMES) {
        const result = sigilPosition(table, index, tSec, out);
        expect(result).toBe(out);
        const again = sigilPosition(table, index, tSec, [0, 0, 0]);
        expect(again).toEqual(out);
        for (let axis = 0; axis < 3; axis += 1) {
          expect(out[axis]).toBeGreaterThanOrEqual(SIGIL_BOX.min[axis] - MARGIN);
          expect(out[axis]).toBeLessThanOrEqual(SIGIL_BOX.max[axis] + MARGIN);
        }
      }
    }
  });

  it("nổi lên theo thời gian trong một chu kỳ (y tăng) và xoay quanh trục giữa hộp giữ nguyên bán kính", () => {
    const first: Vec3 = [0, 0, 0];
    const later: Vec3 = [0, 0, 0];
    const speed = table.speeds[0];
    const quarter = (SIGIL_BOX.max[1] - SIGIL_BOX.min[1]) / speed / 8;
    const start = (SIGIL_BOX.min[1] - table.starts[1]) / speed;
    sigilPosition(table, 0, start + 0.01, first);
    sigilPosition(table, 0, start + quarter, later);
    expect(later[1]).toBeGreaterThan(first[1]);
    const axisX = (SIGIL_BOX.min[0] + SIGIL_BOX.max[0]) / 2;
    const axisZ = (SIGIL_BOX.min[2] + SIGIL_BOX.max[2]) / 2;
    expect(Math.hypot(later[0] - axisX, later[2] - axisZ)).toBeCloseTo(Math.hypot(first[0] - axisX, first[2] - axisZ), 6);
  });

  it("vertex shader dùng mod( và đúng tên thuộc tính instance; hằng số chung có trong SIGIL_SHADER; fragment đọc atlas", () => {
    expect(SIGIL_VERTEX).toContain("mod(");
    for (const name of ["aStart", "aSpeed", "aPhase"]) expect(SIGIL_VERTEX).toContain(name);
    expect(SIGIL_SHADER.spinBase).toBeGreaterThan(0);
    expect(SIGIL_FRAGMENT).toContain("uAtlas");
  });

  it("markParticles vẫn là cách đánh dấu lớp hạt (sigils mang userData particleBase)", () => {
    const { formation } = build();
    const sigils = formation.group.getObjectByName("sigils") as InstancedMesh;
    expect(markParticles(sigils, SIGIL_COUNT).userData.particleBase).toBe(SIGIL_COUNT);
  });
});
