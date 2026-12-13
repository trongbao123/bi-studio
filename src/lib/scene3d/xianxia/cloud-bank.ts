import { BackSide, Group, InstancedBufferAttribute, InstancedMesh, Mesh, PlaneGeometry, ShaderMaterial, SphereGeometry, UniformsLib, UniformsUtils, Vector3, type IUniform } from "three";
import { createCloudNoiseTexture } from "@/lib/scene3d/xianxia/cloud-noise";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { visibleCount } from "@/lib/scene3d/xianxia/realms/particles";
import type { RealmLook } from "@/lib/scene3d/xianxia/realms/realm-look";
import { sharedAsset } from "@/lib/scene3d/xianxia/realms/shared-assets";
import { CLOUD_CORE_FRAGMENT, CLOUD_CORE_VERTEX, CLOUD_PUFF_FRAGMENT, CLOUD_PUFF_VERTEX } from "@/lib/scene3d/xianxia/shaders/cloud-bank.glsl";
import { createRandom } from "@/lib/scene3d/random";

/** Số puff ở mật độ hạt 1, số puff tối thiểu ở mật độ thấp. */
export const CLOUD_PUFFS = 140;
export const CLOUD_MIN_PUFFS = 60;
/** Bán kính lõi cầu che kín; camera trong `0,6 × bán kính` thấy lõi đục hẳn. */
export const CLOUD_CORE_RADIUS = 4;
/** Chiều dài (theo trục bay) và bề rộng của khối mây. */
export const CLOUD_BANK_LENGTH = 22;
export const CLOUD_BANK_WIDTH = 14;
/** Màu mây chặn ở mức này, dưới ngưỡng bloom (0,92) để mây không loé sáng. */
export const CLOUD_COLOR_CEILING = 0.85;
/** Độ đục tối đa của một puff ở giữa thân. */
export const PUFF_PEAK_ALPHA = 0.8;
/** Puff mờ dần khi cách camera trong khoảng `near..far`; dưới `near` quad thu về 0 (không raster). */
export const PUFF_FADE_DISTANCE = { near: 2, far: 6 } as const;

/** Khối mây hiện hẳn khi camera đã lại gần tới bấy nhiêu phần khoảng cách lúc bắt đầu chuyến. */
export const BANK_APPROACH_RATIO = 0.6;

/** Tiến độ chuyến (u) từ đó khối mây mờ dần về 0 ở cuối chuyến, để khối được gỡ khi đã trong suốt. */
export const BANK_DEPARTURE_FROM = 0.6;

/** Thời gian khối mây nghỉ hưu (bị thay hoặc hết chuyến) mờ từ độ hiện lúc đó về 0 trước khi được gỡ. */
export const RETIRE_FADE_SEC = 0.45;

/** Cạnh quad của puff trên màn không quá bấy nhiêu lần khoảng cách tới camera, để puff sát camera không phủ cả màn nhiều lớp. */
export const PUFF_MAX_VIEW_RATIO = 0.4;

/** Hình dạng độ đục của puff (bản CPU song sinh của fragment shader): `smoothstep(rampFrom, rampTo, body·bodyWeight + density·densityWeight − bias)` nhân mép mềm `smoothstep(0, edgeSoftness, 1 − r²)`. */
export const PUFF_SHAPE = { rampFrom: 0.22, rampTo: 0.52, bodyWeight: 0.5, densityWeight: 0.8, bias: 0.2, edgeSoftness: 0.5 } as const;

const PUFF_SIZE = { min: 3, max: 6 } as const;
/** Một nửa số puff xếp thành hành lang quanh trục bay để camera xuyên qua nhiều cụm riêng biệt trước và sau lõi. */
const CORRIDOR_SHARE = 0.35;
const CORRIDOR_RADIUS = { across: 4.5, rise: 2.5 } as const;
const PUFF_DRIFT = 0.6;
const OFFSET_STRIDE = 3;
/** Puff chỉ được vẽ khi khối đã hiện dần quá mức này: dưới đó puff gần như trong suốt mà vẫn tốn fill-rate. */
export const PUFF_MIN_APPROACH_OPACITY = 0.2;
const SEALED_OPACITY = 0.99;
const BANK_HEIGHT_RATIO = 0.45;
const CENTER_RADIUS_EXPONENT = 0.6;
const HOLE_RATIO = 0.5;
const MIN_DIRECTION_LENGTH_SQ = 1e-6;
const CORE_FULL_RATIO = 0.6;
const NOISE_SIZE = 128;
const PUFF_TEXTURE_KEY = "cloud-puff";
const PUFF_RENDER_ORDER = 900;
const CORE_RENDER_ORDER = 910;
const CORE_SEGMENTS = { width: 24, height: 16 } as const;
const BANK_FORWARD = new Vector3(0, 0, 1);

/** Dữ liệu từng puff dựng một lần: lệch khỏi tâm (x,y,z liền nhau), kích thước quad, pha trôi. */
export type CloudBankTable = { readonly offsets: Float32Array; readonly sizes: Float32Array; readonly phases: Float32Array };

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

function smoothstep(edge0: number, edge1: number, value: number): number {
  const ratio = clamp01((value - edge0) / (edge1 - edge0));
  return ratio * ratio * (3 - 2 * ratio);
}

/** Độ đục (trước khi nhân `PUFF_PEAK_ALPHA`, độ mờ theo khoảng cách) của puff tại điểm cách tâm `radius2` (bình phương, 0..1 theo bán kính) với mật độ noise `density`. */
export function puffShapeAlpha(radius2: number, density: number): number {
  const body = Math.sqrt(Math.max(0, 1 - radius2));
  const shape = smoothstep(PUFF_SHAPE.rampFrom, PUFF_SHAPE.rampTo, body * PUFF_SHAPE.bodyWeight + density * PUFF_SHAPE.densityWeight - PUFF_SHAPE.bias);
  return shape * smoothstep(0, PUFF_SHAPE.edgeSoftness, 1 - radius2);
}

/** Cạnh quad thật của puff cách camera `distance`: không quá `PUFF_MAX_VIEW_RATIO × distance`; khớp vertex shader. */
export function puffScreenSize(size: number, distance: number): number {
  return Math.min(size, PUFF_MAX_VIEW_RATIO * distance);
}

/** Độ đục puff theo khoảng cách tới camera: 0 khi sát camera, 1 từ `PUFF_FADE_DISTANCE.far`; khớp vertex shader. */
export function puffFade(distance: number): number {
  return smoothstep(PUFF_FADE_DISTANCE.near, PUFF_FADE_DISTANCE.far, distance);
}

/**
 * Độ đục của lõi cầu theo khoảng cách camera–tâm khối: 1 khi camera sâu trong lõi, 0 từ bán kính lõi trở ra.
 *
 * @remarks Chỉ phụ thuộc tư thế camera nên thuần theo t.
 */
export function coreOpacity(distance: number): number {
  return smoothstep(CLOUD_CORE_RADIUS, CORE_FULL_RATIO * CLOUD_CORE_RADIUS, distance);
}

/**
 * Độ hiện dần của khối mây theo khoảng cách camera–tâm tính tương đối với khoảng cách lúc bắt đầu chuyến (`startDistance`): 0 ở đầu chuyến,
 * 1 khi camera đã lại gần còn `BANK_APPROACH_RATIO` khoảng cách đó; nên khối mây không bật ra ở khung đầu dù trạm nào.
 *
 * @remarks Camera bắt đầu trong bán kính lõi (khối đặt quanh camera hoặc được giữ tại chỗ) thì hiện đủ ngay.
 */
export function bankApproachOpacity(distance: number, startDistance: number): number {
  if (startDistance <= CLOUD_CORE_RADIUS) return 1;
  return smoothstep(startDistance, startDistance * BANK_APPROACH_RATIO, distance);
}

/**
 * Độ hiện của khối mây khi camera rời đi: 1 tới tiến độ chuyến `BANK_DEPARTURE_FROM`, giảm êm về 0 ở cuối chuyến.
 *
 * @remarks Đối xứng với `bankApproachOpacity`: khối mây không bật ra ở đầu chuyến và không biến mất ở cuối chuyến.
 */
export function bankDepartureOpacity(progress: number): number {
  return 1 - smoothstep(BANK_DEPARTURE_FROM, 1, progress);
}

/** Hệ số mờ của khối nghỉ hưu sau `elapsedSec` giây kể từ mốc nghỉ hưu: 1 ngay mốc, giảm êm về 0 sau `RETIRE_FADE_SEC`. Thuần theo thời gian. */
export function bankRetireOpacity(elapsedSec: number): number {
  return 1 - smoothstep(0, RETIRE_FADE_SEC, elapsedSec);
}

/** Độ đục puff gửi shader: phần của độ hiện dần vượt ngưỡng `PUFF_MIN_APPROACH_OPACITY` co về [0, 1], nên puff vào vẽ từ 0, không bậc. */
export function puffBankOpacity(approach: number): number {
  return Math.max(0, (approach - PUFF_MIN_APPROACH_OPACITY) / (1 - PUFF_MIN_APPROACH_OPACITY));
}

function corridorOffset(random: () => number, halfLength: number): Vector3 {
  const angle = random() * Math.PI * 2;
  const spread = Math.sqrt(random());
  return new Vector3(Math.cos(angle) * spread * CORRIDOR_RADIUS.across, Math.sin(angle) * spread * CORRIDOR_RADIUS.rise, (random() * 2 - 1) * halfLength);
}

function bodyOffset(random: () => number, semiAxes: Vec3): Vector3 {
  const direction = new Vector3(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1);
  if (direction.lengthSq() < MIN_DIRECTION_LENGTH_SQ) direction.set(0, 0, 1);
  direction.normalize().multiplyScalar(random() ** CENTER_RADIUS_EXPONENT);
  return new Vector3(direction.x * semiAxes[0], direction.y * semiAxes[1], direction.z * semiAxes[2]);
}

/**
 * Bảng puff: elipxoit dẹt kéo dài theo trục bay (local +z), dày dần về lõi, không tâm puff nào trong `0,5 × CLOUD_CORE_RADIUS` quanh tâm
 * nên camera bay dọc trục không đâm xuyên tâm puff. Tất định theo `seed`.
 */
export function createCloudBankTable(seed: number): CloudBankTable {
  const random = createRandom(seed);
  const semiAxes: Vec3 = [CLOUD_BANK_WIDTH / 2, (CLOUD_BANK_WIDTH / 2) * BANK_HEIGHT_RATIO, CLOUD_BANK_LENGTH / 2];
  const holeRadius = HOLE_RATIO * CLOUD_CORE_RADIUS;
  const offsets = new Float32Array(CLOUD_PUFFS * OFFSET_STRIDE);
  const sizes = new Float32Array(CLOUD_PUFFS);
  const phases = new Float32Array(CLOUD_PUFFS);
  for (let index = 0; index < CLOUD_PUFFS; index += 1) {
    const offset = index < CLOUD_PUFFS * CORRIDOR_SHARE ? corridorOffset(random, semiAxes[2]) : bodyOffset(random, semiAxes);
    if (offset.length() < holeRadius) offset.setLength(holeRadius * (1 + random()));
    offset.toArray(offsets, index * OFFSET_STRIDE);
    sizes[index] = PUFF_SIZE.min + random() * (PUFF_SIZE.max - PUFF_SIZE.min);
    phases[index] = random();
  }
  return { offsets, sizes, phases };
}

/** Màu thân, màu viền sáng và hướng tới đèn chính của khối mây, lấy từ look của cõi. */
export type CloudBankStyle = Pick<RealmLook, "veil" | "veilRim" | "keyLight">;

/**
 * Khối mây 3D trong toạ độ thế giới: puff instanced mềm (1 lệnh vẽ) + lõi cầu che kín (1 lệnh vẽ).
 *
 * @remarks Mới dựng thì ẩn; `place` đặt tâm và trục bay, `setCamera` đặt độ đục lõi theo tư thế camera.
 * Texture noise dùng chung (`sharedAsset`) nên `dispose` không giải phóng nó.
 */
export type CloudBank = {
  readonly object: Group;
  place(center: Vec3, axis: Vec3): void;
  /** Đặt khoảng cách camera–tâm lúc bắt đầu chuyến cho độ hiện dần (mặc định: khoảng cách ở lần `setCamera` đầu sau `place`). */
  setStartDistance(distance: number): void;
  setStyle(style: CloudBankStyle): void;
  /** `progress` là tiến độ u của chuyến (mặc định 0, chưa rời đi): từ `BANK_DEPARTURE_FROM` khối mờ dần về 0. */
  setCamera(position: Vec3, progress?: number): void;
  /** Độ đục lõi đã đặt ở lần `setCamera` gần nhất (0 khi camera ngoài lõi hoặc khối ẩn). */
  coreLevel(): number;
  /** Độ hiện hiện tại: lớn nhất của độ đục puff và lõi (0 khi khối ẩn). */
  visibleLevel(): number;
  /** Nghỉ hưu: lần gọi đầu chốt độ đục puff hiện tại (puff không còn theo camera, tới `place` kế tiếp), độ đục puff và lõi (lõi vẫn theo camera) nhân `level` (0..1) ở mọi `setCamera` sau đó. */
  retireFade(level: number): void;
  /** Hệ số hiện dần (0..1, mặc định 1) nhân vào độ đục puff và lõi: khối đặt muộn lúc camera đã sát thì hiện dần thay vì bật. `place` đặt lại về 1. */
  setPresence(level: number): void;
  setTime(tSec: number): void;
  setDensity(particleDensity: number): void;
  setVisible(visible: boolean): void;
  dispose(): void;
};

type SharedUniforms = { uTime: IUniform<number>; uVeil: IUniform<Vector3>; uVeilRim: IUniform<Vector3>; uKeyLight: IUniform<Vector3>; uBankOpacity: IUniform<number>; uBankCenter: IUniform<Vector3>; uPuff: IUniform<unknown> };

function createSharedUniforms(): SharedUniforms {
  return {
    uTime: { value: 0 },
    uVeil: { value: new Vector3() },
    uVeilRim: { value: new Vector3() },
    uKeyLight: { value: new Vector3(0, 1, 0) },
    uBankOpacity: { value: 0 },
    uBankCenter: { value: new Vector3() },
    uPuff: { value: sharedAsset(PUFF_TEXTURE_KEY, () => createCloudNoiseTexture(NOISE_SIZE)) },
  };
}

function createPuffMesh(table: CloudBankTable, shared: SharedUniforms): InstancedMesh {
  const geometry = new PlaneGeometry(1, 1);
  geometry.setAttribute("aOffset", new InstancedBufferAttribute(table.offsets, OFFSET_STRIDE));
  geometry.setAttribute("aSize", new InstancedBufferAttribute(table.sizes, 1));
  geometry.setAttribute("aPhase", new InstancedBufferAttribute(table.phases, 1));
  const material = new ShaderMaterial({
    vertexShader: CLOUD_PUFF_VERTEX,
    fragmentShader: CLOUD_PUFF_FRAGMENT,
    uniforms: { ...UniformsUtils.merge([UniformsLib.fog]), ...shared },
    defines: { PUFF_FADE_NEAR: PUFF_FADE_DISTANCE.near.toFixed(3), PUFF_FADE_FAR: PUFF_FADE_DISTANCE.far.toFixed(3), PUFF_DRIFT: PUFF_DRIFT.toFixed(3), PUFF_MAX_VIEW_RATIO: PUFF_MAX_VIEW_RATIO.toFixed(3), PUFF_RAMP_FROM: PUFF_SHAPE.rampFrom.toFixed(3), PUFF_RAMP_TO: PUFF_SHAPE.rampTo.toFixed(3), PUFF_BODY_WEIGHT: PUFF_SHAPE.bodyWeight.toFixed(3), PUFF_DENSITY_WEIGHT: PUFF_SHAPE.densityWeight.toFixed(3), PUFF_BIAS: PUFF_SHAPE.bias.toFixed(3), PUFF_EDGE_SOFTNESS: PUFF_SHAPE.edgeSoftness.toFixed(3), PUFF_PEAK_ALPHA: PUFF_PEAK_ALPHA.toFixed(3), CLOUD_COLOR_CEILING: CLOUD_COLOR_CEILING.toFixed(3) },
    transparent: true,
    depthTest: true,
    depthWrite: false,
    fog: true,
  });
  const mesh = new InstancedMesh(geometry, material, CLOUD_PUFFS);
  mesh.name = "cloud-puffs";
  mesh.frustumCulled = false;
  mesh.renderOrder = PUFF_RENDER_ORDER;
  return mesh;
}

function createCoreMesh(shared: SharedUniforms, coreOpacityUniform: IUniform<number>): Mesh {
  const geometry = new SphereGeometry(CLOUD_CORE_RADIUS, CORE_SEGMENTS.width, CORE_SEGMENTS.height);
  const material = new ShaderMaterial({
    vertexShader: CLOUD_CORE_VERTEX,
    fragmentShader: CLOUD_CORE_FRAGMENT,
    uniforms: { ...shared, uCoreOpacity: coreOpacityUniform },
    defines: { CLOUD_COLOR_CEILING: CLOUD_COLOR_CEILING.toFixed(3) },
    side: BackSide,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = "cloud-core";
  mesh.frustumCulled = false;
  mesh.renderOrder = CORE_RENDER_ORDER;
  mesh.visible = false;
  return mesh;
}

/** Dựng một khối mây; mỗi khối có bảng puff riêng theo `opts.seed`. */
export function createCloudBank(opts: { seed: number }): CloudBank {
  const shared = createSharedUniforms();
  const coreOpacityUniform: IUniform<number> = { value: 0 };
  const puffs = createPuffMesh(createCloudBankTable(opts.seed), shared);
  const core = createCoreMesh(shared, coreOpacityUniform);
  const object = new Group();
  object.name = "cloud-bank";
  object.visible = false;
  object.add(puffs, core);
  const center = new Vector3();
  const cameraPosition = new Vector3();
  let startDistance: number | null = null;
  let approachPeak = 0;
  let presence = 1;
  let retirement: { frozenPuff: number; level: number } | null = null;
  let isShown = false;
  let isDisposed = false;

  /** Lõi hiện khi camera trong bán kính lõi; puff chỉ vẽ khi khối đã hiện dần (không còn xa) và lõi chưa che kín (lõi vẽ sau nên puff phía sau là vô ích). */
  const refreshVisibility = (): void => {
    core.visible = isShown && coreOpacityUniform.value > 0;
    puffs.visible = isShown && shared.uBankOpacity.value > 0 && coreOpacityUniform.value < SEALED_OPACITY;
  };

  return {
    object,
    place(newCenter, axis) {
      center.fromArray(newCenter);
      startDistance = null;
      approachPeak = 0;
      presence = 1;
      retirement = null;
      shared.uBankOpacity.value = 0;
      coreOpacityUniform.value = 0;
      shared.uBankCenter.value.copy(center);
      object.position.copy(center);
      object.quaternion.setFromUnitVectors(BANK_FORWARD, new Vector3(...axis).normalize());
    },
    setStyle(style) {
      shared.uVeil.value.fromArray(style.veil);
      shared.uVeilRim.value.fromArray(style.veilRim);
      shared.uKeyLight.value.fromArray(style.keyLight);
    },
    setCamera(position, progress = 0) {
      const distance = center.distanceTo(cameraPosition.fromArray(position));
      startDistance ??= distance;
      approachPeak = Math.max(approachPeak, bankApproachOpacity(distance, startDistance));
      shared.uBankOpacity.value = retirement ? retirement.frozenPuff * retirement.level : puffBankOpacity(Math.min(approachPeak, bankDepartureOpacity(progress))) * presence;
      coreOpacityUniform.value = coreOpacity(distance) * presence * (retirement?.level ?? 1);
      refreshVisibility();
    },
    setStartDistance(distance) {
      startDistance = distance;
    },
    coreLevel: () => (isShown ? coreOpacityUniform.value : 0),
    visibleLevel: () => (isShown ? Math.max(shared.uBankOpacity.value, coreOpacityUniform.value) : 0),
    setPresence(level) {
      presence = level;
    },
    retireFade(level) {
      retirement = { frozenPuff: retirement?.frozenPuff ?? shared.uBankOpacity.value, level };
    },
    setTime(tSec) {
      shared.uTime.value = tSec;
    },
    setDensity(particleDensity) {
      puffs.count = Math.min(CLOUD_PUFFS, Math.max(CLOUD_MIN_PUFFS, visibleCount(CLOUD_PUFFS, particleDensity)));
    },
    setVisible(visible) {
      isShown = visible;
      object.visible = visible;
      refreshVisibility();
    },
    dispose() {
      if (isDisposed) return;
      isDisposed = true;
      for (const mesh of [puffs, core]) {
        mesh.geometry.dispose();
        (mesh.material as ShaderMaterial).dispose();
      }
    },
  };
}
