import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Mesh, PlaneGeometry, ShaderMaterial, type IUniform, type Vector3 } from "three";
import { createRandom } from "@/lib/scene3d/random";
import { WATER_LEVEL } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";
import type { Rgb } from "@/lib/scene3d/xianxia/realms/realm-look";
import { LAKE_MIST_FRAGMENT, LAKE_MIST_VERTEX, MOON_RAYS_FRAGMENT, MOON_RAYS_VERTEX, moonRaysFragmentFor } from "@/lib/scene3d/xianxia/shaders/effects.glsl";

const LAKE_MIST = { size: 1400, lift: 1.0, renderOrder: 4 };
const MOON_RAYS = { count: 28, length: 360, spread: 0.075, distance: 400, renderOrder: -8.5 };

/** Sương trôi sát mặt hồ: một tấm phẳng vừa trên mặt nước, đục theo nhiễu, nhạt dần gần camera và ở chân trời. */
export function createLakeMist(time: IUniform<number>): Mesh {
  const material = new ShaderMaterial({
    vertexShader: LAKE_MIST_VERTEX,
    fragmentShader: LAKE_MIST_FRAGMENT,
    uniforms: { uTime: time, uStrength: { value: 1 } },
    transparent: true,
    depthWrite: false,
  });
  const mist = new Mesh(new PlaneGeometry(LAKE_MIST.size, LAKE_MIST.size), material);
  mist.rotation.x = -Math.PI / 2;
  mist.position.y = WATER_LEVEL + LAKE_MIST.lift;
  mist.name = "lake-mist";
  mist.renderOrder = LAKE_MIST.renderOrder;
  mist.frustumCulled = false;
  return mist;
}

/** Bó tia sáng toả từ tâm trăng: mỗi tia là một tam giác mảnh với độ sáng riêng, vẽ cộng màu, có kiểm độ sâu nên núi, đảo và tháp che được tia (không ghi độ sâu). */
function moonRayGeometry(seed: number, baseSpread: number): BufferGeometry {
  const rand = createRandom(seed);
  const positions = new Float32Array(MOON_RAYS.count * 9);
  const traits = new Float32Array(MOON_RAYS.count * 9);
  for (let ray = 0; ray < MOON_RAYS.count; ray++) {
    const angle = ((ray + rand() * 0.8) / MOON_RAYS.count) * Math.PI * 2;
    const length = MOON_RAYS.length * (0.45 + 0.55 * rand());
    const spread = baseSpread * (0.4 + rand());
    const strength = 0.25 + 0.75 * rand();
    const phase = rand();
    const left = angle - spread;
    const right = angle + spread;
    positions.set([0, 0, 0, Math.cos(left) * length, Math.sin(left) * length, 0, Math.cos(right) * length, Math.sin(right) * length, 0], ray * 9);
    traits.set([0.5, strength, phase, 0, strength, phase, 1, strength, phase], ray * 9);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("aRay", new BufferAttribute(traits, 3));
  return geometry;
}

/** Kiểu tia khác tia trăng mặc định: màu tuyến tính và nửa góc nở (rad) của mỗi tia, tia trăng mặc định 0,075. */
export type RayStyle = { color: Rgb; spread: number };

/**
 * Tia sáng thể tích giả từ trăng: luôn bám camera theo hướng trăng (không thị sai) và quay mặt về camera.
 *
 * @param direction Hướng đơn vị tới nguồn sáng (trăng, hoặc mặt trời khi có `style`).
 * @param style Màu và độ nở của tia; bỏ trống thì giữ đúng tia trăng xanh.
 */
export function createMoonRays(direction: Vector3, time: IUniform<number>, style?: RayStyle): Mesh {
  const material = new ShaderMaterial({
    vertexShader: MOON_RAYS_VERTEX,
    fragmentShader: style ? moonRaysFragmentFor(style.color) : MOON_RAYS_FRAGMENT,
    uniforms: { uTime: time },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });
  const rays = new Mesh(moonRayGeometry(77, style?.spread ?? MOON_RAYS.spread), material);
  rays.name = "moon-rays";
  rays.frustumCulled = false;
  rays.renderOrder = MOON_RAYS.renderOrder;
  rays.position.copy(direction).multiplyScalar(MOON_RAYS.distance);
  rays.onBeforeRender = (_renderer, _scene, camera) => {
    rays.position.copy(camera.position).addScaledVector(direction, MOON_RAYS.distance);
    rays.quaternion.copy(camera.quaternion);
    rays.updateMatrixWorld();
  };
  return rays;
}

const MIST_MIN_STRENGTH = 0.4;

/** Sương hồ mỏng đi theo mật độ hạt (0..1) nhưng không biến mất hẳn. */
export function setLakeMistDensity(mist: Mesh, particleDensity: number): void {
  (mist.material as ShaderMaterial).uniforms.uStrength.value = MIST_MIN_STRENGTH + (1 - MIST_MIN_STRENGTH) * Math.min(1, Math.max(0, particleDensity));
}
