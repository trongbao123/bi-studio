import { InstancedMesh, Mesh, type ShaderMaterial } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BLOOM_SETTINGS } from "@/lib/scene3d/xianxia/post-fx";
import {
  BANK_DEPARTURE_FROM,
  RETIRE_FADE_SEC,
  CLOUD_BANK_LENGTH,
  CLOUD_COLOR_CEILING,
  CLOUD_CORE_RADIUS,
  CLOUD_MIN_PUFFS,
  CLOUD_PUFFS,
  PUFF_FADE_DISTANCE,
  PUFF_PEAK_ALPHA,
  bankApproachOpacity,
  bankDepartureOpacity,
  bankRetireOpacity,
  coreOpacity,
  createCloudBank,
  createCloudBankTable,
  puffFade,
  puffScreenSize,
  PUFF_MAX_VIEW_RATIO,
  type CloudBank,
} from "@/lib/scene3d/xianxia/cloud-bank";
import { cloudCoverage, screenAreaRatio } from "@/lib/scene3d/xianxia/cloud-coverage.test-util";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { visibleCount } from "@/lib/scene3d/xianxia/realms/particles";
import { isShared, resetSharedAssetsForTest } from "@/lib/scene3d/xianxia/realms/shared-assets";

const SEED = 5;
const ORIGIN: Vec3 = [0, 0, 0];
const FORWARD: Vec3 = [0, 0, 1];
const GRID = { cols: 16, rows: 9 };
const MIN_COVERAGE_INSIDE = 0.9;
const MAX_COVERAGE_FAR = 0.2;
const FAR_LENGTHS = 3;

const stationLookingAtCenter = (distance: number) => ({ position: [0, 0, -distance] as Vec3, target: ORIGIN, fov: 40 });
const bankAtOrigin = { center: ORIGIN, axis: FORWARD };

function meshesOf(bank: CloudBank): Mesh[] {
  const meshes: Mesh[] = [];
  bank.object.traverse((child) => {
    if ((child as Mesh).isMesh) meshes.push(child as Mesh);
  });
  return meshes;
}

const puffsOf = (bank: CloudBank): InstancedMesh => bank.object.getObjectByName("cloud-puffs") as InstancedMesh;
const coreOf = (bank: CloudBank): Mesh => bank.object.getObjectByName("cloud-core") as Mesh;
const uniformsOf = (mesh: Mesh): ShaderMaterial["uniforms"] => (mesh.material as ShaderMaterial).uniforms;

afterEach(() => resetSharedAssetsForTest());

describe("(c1) độ đục lõi theo khoảng cách camera", () => {
  it("1 sâu trong lõi, 0 từ bán kính lõi ra, không tăng theo khoảng cách", () => {
    expect(coreOpacity(0)).toBe(1);
    expect(coreOpacity(0.6 * CLOUD_CORE_RADIUS)).toBe(1);
    expect(coreOpacity(CLOUD_CORE_RADIUS)).toBe(0);
    let previous = 1;
    for (let distance = 0; distance <= 2 * CLOUD_CORE_RADIUS; distance += 0.05) {
      const opacity = coreOpacity(distance);
      expect(opacity).toBeLessThanOrEqual(previous + 1e-12);
      previous = opacity;
    }
  });
});

describe("hiện dần tương đối theo chuyến, không có bậc", () => {
  const START_DISTANCES = [4.5, 6, 7.3, 9, 13.4, 20, 60];
  const MAX_START_OPACITY = 0.05;

  it.each(START_DISTANCES)("camera bắt đầu cách tâm %d: độ hiện = 0 ngay khung đầu, 1 khi đã lại gần quá 60% khoảng cách đó (hoặc trong khoảng hiện hẳn tuyệt đối)", (start) => {
    expect(bankApproachOpacity(start, start)).toBeLessThanOrEqual(MAX_START_OPACITY);
    expect(bankApproachOpacity(0.5 * start, start)).toBe(1);
  });

  it("camera đã trong lõi lúc bắt đầu (khối được giữ tại chỗ hoặc vừa đặt quanh camera): hiện đủ ngay", () => {
    expect(bankApproachOpacity(0, 0)).toBe(1);
    expect(bankApproachOpacity(5, CLOUD_CORE_RADIUS)).toBe(1);
  });

  it("setStartDistance: puff không vẽ ở khung đầu và độ đục puff tăng liên tục từ 0 khi vừa vượt ngưỡng vẽ (không bậc)", () => {
    const bank = createCloudBank({ seed: SEED });
    bank.place(ORIGIN, FORWARD);
    bank.setVisible(true);
    bank.setStartDistance(7.3);
    bank.setCamera([0, 0, -7.3]);
    expect(puffsOf(bank).visible).toBe(false);
    let firstVisibleOpacity: number | null = null;
    let previous = 0;
    for (let distance = 7.3; distance >= 0; distance -= 0.01) {
      bank.setCamera([0, 0, -distance]);
      const opacity = uniformsOf(puffsOf(bank)).uBankOpacity.value as number;
      if (puffsOf(bank).visible && firstVisibleOpacity === null) firstVisibleOpacity = opacity;
      if (puffsOf(bank).visible) expect(opacity - previous).toBeLessThanOrEqual(0.05);
      previous = puffsOf(bank).visible ? opacity : 0;
    }
    expect(firstVisibleOpacity).not.toBeNull();
    expect(firstVisibleOpacity!).toBeLessThanOrEqual(MAX_START_OPACITY);
  });
});

describe("khối mây mờ dần khi rời đi", () => {
  it("bankDepartureOpacity: 1 tới BANK_DEPARTURE_FROM, giảm đơn điệu êm về 0 ở u = 1", () => {
    expect(bankDepartureOpacity(0)).toBe(1);
    expect(bankDepartureOpacity(BANK_DEPARTURE_FROM)).toBe(1);
    expect(bankDepartureOpacity(1)).toBe(0);
    let previous = 1;
    for (let progress = BANK_DEPARTURE_FROM; progress <= 1; progress += 0.01) {
      const opacity = bankDepartureOpacity(progress);
      expect(opacity).toBeLessThanOrEqual(previous);
      expect(previous - opacity).toBeLessThanOrEqual(0.05);
      previous = opacity;
    }
  });

  it("setCamera(…, u → 1): độ đục puff về 0 và puff thôi vẽ dù camera còn gần khối", () => {
    const bank = createCloudBank({ seed: SEED });
    bank.place(ORIGIN, FORWARD);
    bank.setVisible(true);
    bank.setStartDistance(20);
    bank.setCamera([0, 0, -8], 0.5);
    const fullOpacity = uniformsOf(puffsOf(bank)).uBankOpacity.value as number;
    bank.setCamera([0, 0, -8], 0.9);
    const fadingOpacity = uniformsOf(puffsOf(bank)).uBankOpacity.value as number;
    bank.setCamera([0, 0, -8], 1);
    expect(fullOpacity).toBe(1);
    expect(fadingOpacity).toBeLessThan(fullOpacity);
    expect(uniformsOf(puffsOf(bank)).uBankOpacity.value).toBe(0);
    expect(puffsOf(bank).visible).toBe(false);
  });
});

describe("khối mây nghỉ hưu", () => {
  it("bankRetireOpacity: 1 tại mốc, về 0 sau RETIRE_FADE_SEC, giảm êm", () => {
    expect(bankRetireOpacity(0)).toBe(1);
    expect(bankRetireOpacity(RETIRE_FADE_SEC)).toBe(0);
    expect(bankRetireOpacity(-1)).toBe(1);
    let previous = 1;
    for (let elapsed = 0; elapsed <= RETIRE_FADE_SEC; elapsed += RETIRE_FADE_SEC / 60) {
      const opacity = bankRetireOpacity(elapsed);
      expect(previous - opacity).toBeLessThanOrEqual(0.06);
      previous = opacity;
    }
  });

  it("retireFade chốt độ đục puff hiện tại, setCamera không đổi nó ngoài hệ số; place trả về trạng thái mới", () => {
    const bank = createCloudBank({ seed: SEED });
    bank.place(ORIGIN, FORWARD);
    bank.setVisible(true);
    bank.setStartDistance(20);
    bank.setCamera([0, 0, -8]);
    const frozen = uniformsOf(puffsOf(bank)).uBankOpacity.value as number;
    expect(frozen).toBeGreaterThan(0);
    bank.retireFade(0.5);
    bank.setCamera([0, 0, -300], 0.9);
    expect(uniformsOf(puffsOf(bank)).uBankOpacity.value).toBeCloseTo(frozen * 0.5, 10);
    expect(bank.visibleLevel()).toBeCloseTo(frozen * 0.5, 10);
    bank.retireFade(0);
    bank.setCamera([0, 0, -300], 0.9);
    expect(bank.visibleLevel()).toBe(0);
    bank.place(ORIGIN, FORWARD);
    expect(bank.visibleLevel()).toBe(0);
  });
});

describe("(c2) độ phủ của khối mây theo tia từ camera", () => {
  const table = createCloudBankTable(SEED);

  it("camera cách tâm 2·R trên trục nhìn vào tâm: ≥ 90% tia bị mây che (đã thấy khối dày)", () => {
    expect(cloudCoverage(table, bankAtOrigin, stationLookingAtCenter(2 * CLOUD_CORE_RADIUS), GRID)).toBeGreaterThanOrEqual(MIN_COVERAGE_INSIDE);
  });

  it("camera cách tâm 3 lần chiều dài khối: ≤ 20% tia (nhìn từ xa là khối có biên)", () => {
    expect(cloudCoverage(table, bankAtOrigin, stationLookingAtCenter(FAR_LENGTHS * CLOUD_BANK_LENGTH), GRID)).toBeLessThanOrEqual(MAX_COVERAGE_FAR);
  });
});

describe("(c3) bảng puff và khối mây", () => {
  it("bảng tất định theo seed, đủ puff, không tâm puff nào trong 0,5·R quanh tâm, trong elipxoit", () => {
    const first = createCloudBankTable(SEED);
    const second = createCloudBankTable(SEED);
    expect(Array.from(first.offsets)).toEqual(Array.from(second.offsets));
    expect(Array.from(createCloudBankTable(SEED + 1).offsets)).not.toEqual(Array.from(first.offsets));
    expect(first.sizes).toHaveLength(CLOUD_PUFFS);
    expect(first.phases).toHaveLength(CLOUD_PUFFS);
    for (let index = 0; index < CLOUD_PUFFS; index += 1) {
      const [x, y, z] = [first.offsets[index * 3], first.offsets[index * 3 + 1], first.offsets[index * 3 + 2]];
      expect(Math.hypot(x, y, z)).toBeGreaterThanOrEqual(0.5 * CLOUD_CORE_RADIUS - 1e-6);
      expect(Math.abs(z)).toBeLessThanOrEqual(CLOUD_BANK_LENGTH / 2 + 4 * CLOUD_CORE_RADIUS);
    }
  });

  it("setDensity: số puff = max(CLOUD_MIN_PUFFS, visibleCount(CLOUD_PUFFS, mật độ)); tối đa 3 mesh", () => {
    const bank = createCloudBank({ seed: SEED });
    expect(meshesOf(bank).length).toBeLessThanOrEqual(3);
    for (const density of [0, 0.2, 0.5, 1]) {
      bank.setDensity(density);
      expect(puffsOf(bank).count).toBe(Math.max(CLOUD_MIN_PUFFS, visibleCount(CLOUD_PUFFS, density)));
    }
  });

  it("setTime đặt uTime; setStyle ghi veil/veilRim/keyLight vào uniform", () => {
    const bank = createCloudBank({ seed: SEED });
    bank.setTime(6);
    bank.setStyle({ veil: [0.1, 0.2, 0.3], veilRim: [0.4, 0.5, 0.6], keyLight: [0, 1, 0] });
    for (const mesh of [puffsOf(bank), coreOf(bank)]) {
      const uniforms = uniformsOf(mesh);
      expect(uniforms.uTime.value).toBe(6);
      expect(uniforms.uVeil.value.toArray()).toEqual([0.1, 0.2, 0.3]);
      expect(uniforms.uVeilRim.value.toArray()).toEqual([0.4, 0.5, 0.6]);
      expect(uniforms.uKeyLight.value.toArray()).toEqual([0, 1, 0]);
    }
  });

  it("setCamera ở tâm khối: độ đục lõi 1; xa hơn bán kính lõi: 0 và lõi ẩn", () => {
    const bank = createCloudBank({ seed: SEED });
    bank.place([10, 20, 30], FORWARD);
    bank.setVisible(true);
    bank.setCamera([10, 20, 30]);
    expect(uniformsOf(coreOf(bank)).uCoreOpacity.value).toBe(1);
    expect(coreOf(bank).visible).toBe(true);
    bank.setCamera([10, 20, 30 + 2 * CLOUD_CORE_RADIUS]);
    expect(uniformsOf(coreOf(bank)).uCoreOpacity.value).toBe(0);
    expect(coreOf(bank).visible).toBe(false);
  });

  it("mới dựng thì ẩn; setVisible(false) ẩn cả lõi", () => {
    const bank = createCloudBank({ seed: SEED });
    expect(bank.object.visible).toBe(false);
    bank.place(ORIGIN, FORWARD);
    bank.setVisible(true);
    bank.setCamera(ORIGIN);
    expect(bank.object.visible).toBe(true);
    bank.setVisible(false);
    expect(bank.object.visible).toBe(false);
    expect(coreOf(bank).visible).toBe(false);
  });

  it("place đặt tâm và quay trục local +z về trục bay", () => {
    const bank = createCloudBank({ seed: SEED });
    bank.place([5, 6, 7], [1, 0, 0]);
    expect(bank.object.position.toArray()).toEqual([5, 6, 7]);
    const forward = [0, 0, 1] as const;
    const rotated = bank.object.localToWorld(bank.object.worldToLocal(bank.object.position.clone()).set(...forward)).sub(bank.object.position);
    expect(rotated.x).toBeCloseTo(1, 6);
    expect(rotated.z).toBeCloseTo(0, 6);
  });
});

describe("lõi che kín đè lên cảnh, màu dưới ngưỡng bloom", () => {
  it("lõi: depthTest/depthWrite tắt, không chịu sương mù, vẽ sau puff và sau mọi vật thể của cảnh", () => {
    const bank = createCloudBank({ seed: SEED });
    const material = coreOf(bank).material as ShaderMaterial;
    expect(material.depthTest).toBe(false);
    expect(material.depthWrite).toBe(false);
    expect(material.fog).toBe(false);
    expect(material.transparent).toBe(true);
    expect(coreOf(bank).renderOrder).toBeGreaterThan(puffsOf(bank).renderOrder);
    expect(puffsOf(bank).renderOrder).toBeGreaterThan(0);
  });

  it("puff: thử độ sâu bật, không ghi độ sâu, chịu sương mù của cảnh", () => {
    const material = puffsOf(createCloudBank({ seed: SEED })).material as ShaderMaterial;
    expect(material.depthTest).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.fog).toBe(true);
  });

  it("màu mây chặn ở CLOUD_COLOR_CEILING < ngưỡng bloom, cả puff lẫn lõi", () => {
    expect(CLOUD_COLOR_CEILING).toBeLessThan(BLOOM_SETTINGS.threshold);
    const bank = createCloudBank({ seed: SEED });
    for (const mesh of [puffsOf(bank), coreOf(bank)]) {
      const material = mesh.material as ShaderMaterial;
      expect(Number(material.defines.CLOUD_COLOR_CEILING)).toBeCloseTo(CLOUD_COLOR_CEILING, 6);
      expect(material.fragmentShader).toMatch(/min\(color, vec3\(CLOUD_COLOR_CEILING\)\)/);
    }
  });
});

describe("puff sát camera thu về 0 trong vertex shader", () => {
  it("puffFade: 0 từ khoảng cách near trở vào, 1 từ far trở ra, tăng dần", () => {
    expect(puffFade(0)).toBe(0);
    expect(puffFade(PUFF_FADE_DISTANCE.near)).toBe(0);
    expect(puffFade(PUFF_FADE_DISTANCE.far)).toBe(1);
    expect(puffFade((PUFF_FADE_DISTANCE.near + PUFF_FADE_DISTANCE.far) / 2)).toBeGreaterThan(0);
    expect(puffFade((PUFF_FADE_DISTANCE.near + PUFF_FADE_DISTANCE.far) / 2)).toBeLessThan(1);
    expect(PUFF_PEAK_ALPHA).toBeLessThan(1);
  });

  it("vertex shader nhân kích thước quad với cờ sống (0 khi fade = 0), define khớp hằng TS", () => {
    const material = puffsOf(createCloudBank({ seed: SEED })).material as ShaderMaterial;
    expect(material.vertexShader).toMatch(/min\(aSize,[^;]*\*\s*live/);
    expect(material.vertexShader).toMatch(/live\s*=\s*step\(/);
    expect(Number(material.defines.PUFF_FADE_NEAR)).toBeCloseTo(PUFF_FADE_DISTANCE.near, 6);
    expect(Number(material.defines.PUFF_FADE_FAR)).toBeCloseTo(PUFF_FADE_DISTANCE.far, 6);
  });
});

describe("cụm mây có khối dọc đường bay và lõi trôi theo camera", () => {
  const CORRIDOR_RADIUS = 5.5;
  const MIN_CORRIDOR_SHARE = 0.35;
  const MIN_NOISE_LAYERS = 3;

  it("ít nhất 35% puff nằm trong hành lang quanh trục bay (ngoài vùng lõi) để camera xuyên qua nhiều lớp cụm riêng biệt, ở cả hai phía trước và sau tâm", () => {
    const table = createCloudBankTable(SEED);
    let corridor = 0;
    let before = 0;
    let after = 0;
    for (let index = 0; index < CLOUD_PUFFS; index += 1) {
      const [x, y, z] = [table.offsets[index * 3], table.offsets[index * 3 + 1], table.offsets[index * 3 + 2]];
      if (Math.hypot(x, y) > CORRIDOR_RADIUS || Math.abs(z) < CLOUD_CORE_RADIUS) continue;
      corridor += 1;
      if (z < 0) before += 1;
      else after += 1;
    }
    expect(corridor / CLOUD_PUFFS).toBeGreaterThanOrEqual(MIN_CORRIDOR_SHARE);
    expect(before).toBeGreaterThan(corridor * 0.3);
    expect(after).toBeGreaterThan(corridor * 0.3);
  });

  it("lõi lấy mẫu noise nhiều lớp theo vị trí thế giới dọc đường nhìn (cameraPosition) và theo uTime, nên trôi khi camera di chuyển", () => {
    const shader = (coreOf(createCloudBank({ seed: SEED })).material as ShaderMaterial).fragmentShader;
    expect(shader).toMatch(/cameraPosition/);
    expect(shader).toMatch(/uTime/);
    expect(shader.match(/coreLayer\(direction/g)?.length ?? 0).toBeGreaterThanOrEqual(MIN_NOISE_LAYERS);
  });
});

describe("fill-rate: không vẽ puff khi vô ích, thu nhỏ puff gần camera", () => {
  /** Trần overdraw của puff (bội số diện tích màn): bản chưa giới hạn đo được 50–70; đặt 18 sau khi đo GPU thật ở phiên bản này. */
  const MAX_SCREEN_AREA = 18;
  const SEEDS = [3, 5, 8, 11];

  it("puff không được vẽ khi khối ở xa (độ đục hiện dần = 0) hoặc khi lõi đã che kín (≥ 0,99); vẫn vẽ ở khoảng giữa", () => {
    const bank = createCloudBank({ seed: SEED });
    bank.place(ORIGIN, FORWARD);
    bank.setVisible(true);
    bank.setCamera([0, 0, -3 * CLOUD_BANK_LENGTH]);
    expect(puffsOf(bank).visible).toBe(false);
    bank.setCamera([0, 0, -7]);
    expect(puffsOf(bank).visible).toBe(true);
    bank.setCamera([0, 0, -3]);
    expect(puffsOf(bank).visible).toBe(true);
    bank.setCamera(ORIGIN);
    expect(puffsOf(bank).visible).toBe(false);
    expect(coreOf(bank).visible).toBe(true);
    bank.setVisible(false);
    bank.setCamera([0, 0, -7]);
    expect(puffsOf(bank).visible).toBe(false);
  });

  it("kích thước quad trên màn của một puff không quá PUFF_MAX_VIEW_RATIO lần khoảng cách tới camera", () => {
    expect(puffScreenSize(10, 4)).toBeCloseTo(PUFF_MAX_VIEW_RATIO * 4, 9);
    expect(puffScreenSize(1, 40)).toBe(1);
    for (const distance of [0.5, 1, 2, 5, 20]) expect(puffScreenSize(8, distance)).toBeLessThanOrEqual(PUFF_MAX_VIEW_RATIO * distance + 1e-9);
  });

  it.each(SEEDS)("seed %i: tổng diện tích quad trên màn ≤ 18 lần màn hình trên suốt quãng bay vào (cách tâm 13,8 → 2,4)", (seed) => {
    const table = createCloudBankTable(seed);
    for (let distance = 13.8; distance >= 2.4; distance -= 0.2) {
      expect(screenAreaRatio(table, bankAtOrigin, stationLookingAtCenter(distance), 13.8), `cách tâm ${distance.toFixed(1)}`).toBeLessThanOrEqual(MAX_SCREEN_AREA);
    }
  });
});

describe("(c4) dispose", () => {
  it("dispose geometry và material của khối đúng 1 lần (gọi lại không thêm); texture puff dùng chung không bị dispose", () => {
    const bank = createCloudBank({ seed: SEED });
    const texture = uniformsOf(puffsOf(bank)).uPuff.value as { dispose(): void; userData: Record<string, unknown> };
    expect(isShared(texture)).toBe(true);
    const spies = meshesOf(bank).flatMap((mesh) => [vi.spyOn(mesh.geometry, "dispose"), vi.spyOn(mesh.material as ShaderMaterial, "dispose")]);
    const textureDispose = vi.spyOn(texture, "dispose");
    bank.dispose();
    bank.dispose();
    spies.forEach((spy) => expect(spy).toHaveBeenCalledTimes(1));
    expect(textureDispose).not.toHaveBeenCalled();
  });
});
