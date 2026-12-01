import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  PerspectiveCamera,
  Points,
  ShaderMaterial,
  type Material,
  type Mesh,
  type Object3D,
  type Texture,
  type WebGLRenderer,
} from "three";
import { PARTICLE_FRAGMENT, PARTICLE_VERTEX } from "../shaders/particles.glsl";

export interface SceneSize {
  width: number;
  height: number;
}

/** Vị trí con trỏ chuẩn hoá về [-1, 1]. */
export interface Pointer {
  x: number;
  y: number;
}

/** Hợp đồng mọi cảnh nền: engine chỉ gọi 4 hàm này. `frame` tự vẽ bằng renderer đã nhận ở `init`. */
export interface BackdropScene {
  init(renderer: WebGLRenderer, size: SceneSize): void;
  frame(tMs: number, pointer: Pointer): void;
  resize(size: SceneSize): void;
  dispose(): void;
}

export const PARALLAX_RAD = (3 * Math.PI) / 180;

/** PRNG tất định (mulberry32) để cảnh dựng lại giống hệt, không phụ thuộc Math.random. */
export function createRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Xấp xỉ Gauss (tổng 3 số đều) trong khoảng [-1, 1]. */
export function gaussish(rand: () => number): number {
  return (rand() + rand() + rand()) * (2 / 3) - 1;
}

export interface ParticleBuffers {
  positions: Float32Array;
  seeds: Float32Array;
  kinds: Float32Array;
}

export function allocParticles(count: number): ParticleBuffers {
  return {
    positions: new Float32Array(count * 3),
    seeds: new Float32Array(count * 4),
    kinds: new Float32Array(count),
  };
}

export function toGeometry(b: ParticleBuffers): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(b.positions, 3));
  geometry.setAttribute("aSeed", new BufferAttribute(b.seeds, 4));
  geometry.setAttribute("aKind", new BufferAttribute(b.kinds, 1));
  return geometry;
}

export interface ParticleMaterialOptions {
  size: number;
  fog: number;
  drift?: number;
  floorSpan?: number;
}

export function createParticleMaterial(o: ParticleMaterialOptions): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: PARTICLE_VERTEX,
    fragmentShader: PARTICLE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPx: { value: 1 },
      uSize: { value: o.size },
      uFog: { value: o.fog },
      uDrift: { value: o.drift ?? 0 },
      uFloorSpan: { value: o.floorSpan ?? 40 },
    },
  });
}

export function createPoints(geometry: BufferGeometry, material: ShaderMaterial): Points {
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  return points;
}

/** Cảnh giữ camera riêng; chiều dài camera lùi ra khi màn hẹp (mobile dọc) để không cắt cảnh. */
export function createCamera(size: SceneSize, z: number): PerspectiveCamera {
  const camera = new PerspectiveCamera(55, 1, 0.1, 80);
  camera.position.set(0, 0, z);
  fitCamera(camera, size, z);
  return camera;
}

export function fitCamera(camera: PerspectiveCamera, size: SceneSize, baseZ: number): void {
  const aspect = size.width / Math.max(size.height, 1);
  camera.aspect = aspect;
  camera.position.z = aspect < 1 ? baseZ + (1 - aspect) * 6 : baseZ;
  camera.updateProjectionMatrix();
}

/** Làm mượt con trỏ theo thời gian thực (không phụ thuộc fps). */
export function easeToward(current: number, target: number, dtSec: number, rate = 3): number {
  return current + (target - current) * (1 - Math.exp(-dtSec * rate));
}

/** Giải phóng geometry, material và texture (kể cả uniform kiểu texture) của cả cây đối tượng. */
export function disposeTree(root: Object3D): void {
  root.traverse((node) => {
    const mesh = node as Partial<Mesh>;
    mesh.geometry?.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    materials.forEach(disposeMaterial);
  });
}

function disposeMaterial(material: Material): void {
  const record = material as unknown as Record<string, unknown>;
  Object.values(record).forEach(disposeIfTexture);
  const uniforms = record.uniforms as Record<string, { value: unknown }> | undefined;
  if (uniforms) Object.values(uniforms).forEach((u) => disposeIfTexture(u.value));
  material.dispose();
}

function disposeIfTexture(value: unknown): void {
  const texture = value as Texture | null;
  if (texture && (texture as { isTexture?: boolean }).isTexture) texture.dispose();
}
