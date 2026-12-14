import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector2, type IUniform, type WebGLRenderer } from "three";
import { createRandom } from "@/lib/scene3d/random";
import { STAR_FRAGMENT, STAR_VERTEX } from "@/lib/scene3d/xianxia/shaders/sky.glsl";

/** Tham số nền sao: hạt giống, số sao, bán kính vòm, độ cao tối thiểu (sin góc ngẩng, âm cho sao dưới chân trời) và uniform thời gian dùng chung của cõi. */
export type StarfieldOptions = { seed: number; count: number; radius: number; minElevation: number; time: IUniform<number> };

const SEED_OFFSET = 4242;
const SIZE = { min: 1.6, max: 5.5 };
const BRIGHTNESS = { min: 0.7, max: 2.6 };
const RARITY_POWER = 4;
const REFERENCE_HEIGHT = 1080;
const RENDER_ORDER = -9;
const AXES = 3;
const SCRATCH_VECTOR = new Vector2();

function lerp(min: number, max: number, amount: number): number {
  return min + (max - min) * amount;
}

function starGeometry(opts: StarfieldOptions): BufferGeometry {
  const rand = createRandom(opts.seed + SEED_OFFSET);
  const positions = new Float32Array(opts.count * AXES);
  const traits = new Float32Array(opts.count * AXES);
  for (let index = 0; index < opts.count; index += 1) {
    const elevation = lerp(opts.minElevation, 1, rand());
    const azimuth = rand() * Math.PI * 2;
    const ring = Math.sqrt(1 - elevation * elevation);
    positions.set([Math.cos(azimuth) * ring * opts.radius, elevation * opts.radius, Math.sin(azimuth) * ring * opts.radius], index * AXES);
    const rarity = Math.pow(rand(), RARITY_POWER);
    traits.set([lerp(SIZE.min, SIZE.max, rarity), rand(), lerp(BRIGHTNESS.min, BRIGHTNESS.max, rarity)], index * AXES);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, AXES));
  geometry.setAttribute("aStar", new BufferAttribute(traits, AXES));

  return geometry;
}

/**
 * Nền sao: `count` sao rải đều theo độ cao trên vòm bán kính `radius`, nhấp nháy theo `time`, sao hiếm to và sáng hơn (chạm bloom).
 *
 * @param opts.seed Hạt giống vị trí và thuộc tính; cùng tham số cho cùng bầu trời.
 * @remarks Sao đi theo camera (shader ghim ở mặt phẳng xa) nên không có thị sai; kích thước điểm co theo chiều cao khung vẽ.
 */
export function createStarfield(opts: StarfieldOptions): Points {
  const pixelScale: IUniform<number> = { value: 1 };
  const material = new ShaderMaterial({
    vertexShader: STAR_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    uniforms: { uTime: opts.time, uPixelScale: pixelScale },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const stars = new Points(starGeometry(opts), material);
  stars.name = "stars";
  stars.frustumCulled = false;
  stars.renderOrder = RENDER_ORDER;
  stars.onBeforeRender = (renderer: WebGLRenderer) => {
    pixelScale.value = renderer.getDrawingBufferSize(SCRATCH_VECTOR).y / REFERENCE_HEIGHT;
  };

  return stars;
}
