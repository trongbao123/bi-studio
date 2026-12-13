import { Color, Group, Mesh, PlaneGeometry, ShaderMaterial, Vector2, type IUniform } from "three";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { markLayer } from "@/lib/scene3d/xianxia/realms/particles";
import type { Rgb } from "@/lib/scene3d/xianxia/realms/realm-look";
import { CLOUD_SEA_FRAGMENT, CLOUD_SEA_VERTEX } from "@/lib/scene3d/xianxia/shaders/cloud-sea.glsl";

/** Tuỳ chọn biển mây: tâm lớp thấp nhất ở `y`, cạnh vuông `size`, `layers` lớp cách nhau `layerGap`, màu thân (`bottom` → `top`), màu mép sáng `rim` và màu sương xa `haze` (mặc định xanh đêm), tần số nhiễu `scale` (mặc định 0,010 trên đơn vị thế giới), độ nổi khối `relief` (mặc định 6), hướng mặt trời và uniform thời gian của cõi. */
export type CloudSeaOptions = { seed: number; y: number; size: number; layers: number; layerGap: number; top: Rgb; bottom: Rgb; rim?: Rgb; haze?: Rgb; scale?: number; relief?: number; sunDirection: Vec3; time: IUniform<number> };

export type CloudSea = { readonly group: Group; setDensity(particleDensity: number): void };

const RENDER_ORDER_BASE = 1;
const STRENGTH = { top: 0.92, step: 0.18, thinnest: 0.4 } as const;
const BRIGHTNESS = { lowest: 0.7, highest: 1 } as const;
const FADE_REACH = { near: 220, far: 1300 } as const;
const DEFAULT_SCALE = 0.01;
const DEFAULT_RELIEF = 6;
const SEED_STRIDE = 13.7;
const SEED_SCALE = 0.37;
const DEFAULT_RIM: Rgb = [0.3, 0.42, 0.58];
const DEFAULT_HAZE: Rgb = [0.03, 0.08, 0.2];

/** Số lớp biển mây còn hiện: `max(1, round(layers × particleDensity))`. */
export function cloudLayersVisible(layers: number, particleDensity: number): number {
  return Math.max(1, Math.round(layers * particleDensity));
}

function layerStrength(index: number, particleDensity: number): number {
  const base = STRENGTH.top - STRENGTH.step * index;
  return base * (STRENGTH.thinnest + (1 - STRENGTH.thinnest) * particleDensity);
}

function layerBrightness(index: number, layers: number): number {
  if (layers === 1) return BRIGHTNESS.highest;
  return BRIGHTNESS.lowest + ((BRIGHTNESS.highest - BRIGHTNESS.lowest) * index) / (layers - 1);
}

function layerMaterial(opts: CloudSeaOptions, index: number, sun: Vector2): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: CLOUD_SEA_VERTEX,
    fragmentShader: CLOUD_SEA_FRAGMENT,
    uniforms: {
      uTime: opts.time,
      uSeed: { value: opts.seed * SEED_SCALE + index * SEED_STRIDE },
      uStrength: { value: layerStrength(index, 1) },
      uBrightness: { value: layerBrightness(index, opts.layers) },
      uTop: { value: new Color(...opts.top) },
      uBottom: { value: new Color(...opts.bottom) },
      uRim: { value: new Color(...(opts.rim ?? DEFAULT_RIM)) },
      uHaze: { value: new Color(...(opts.haze ?? DEFAULT_HAZE)) },
      uSun: { value: sun },
      uFade: { value: new Vector2(FADE_REACH.near, FADE_REACH.far) },
      uScale: { value: opts.scale ?? DEFAULT_SCALE },
      uRelief: { value: opts.relief ?? DEFAULT_RELIEF },
    },
    transparent: true,
    depthWrite: false,
  });
}

/**
 * Biển mây phong cảnh: `layers` mặt phẳng nhiễu fbm xếp chồng cách nhau `layerGap` để có thị sai, lớp thấp tối hơn, mép sáng phía mặt trời, xa dần tan vào sương.
 *
 * @remarks Khác khối mây chuyển cảnh của world. Mỗi lớp là một lớp trong suốt lớn (`markLayer`); `setDensity` ẩn bớt lớp trên cùng và làm mỏng mọi lớp.
 */
export function createCloudSea(opts: CloudSeaOptions): CloudSea {
  const group = new Group();
  group.name = "cloud-sea";
  const geometry = new PlaneGeometry(opts.size, opts.size).rotateX(-Math.PI / 2);
  const sun = new Vector2(opts.sunDirection[0], opts.sunDirection[2]).normalize();
  const layers = Array.from({ length: opts.layers }, (_, index) => {
    const layer = markLayer(new Mesh(geometry, layerMaterial(opts, index, sun)));
    layer.name = "cloud-sea-layer";
    layer.position.y = opts.y + index * opts.layerGap;
    layer.renderOrder = RENDER_ORDER_BASE + index;
    layer.frustumCulled = false;
    return layer;
  });
  group.add(...layers);
  return {
    group,
    setDensity(particleDensity) {
      const visible = cloudLayersVisible(opts.layers, particleDensity);
      layers.forEach((layer, index) => {
        layer.visible = index < visible;
        (layer.material as ShaderMaterial).uniforms.uStrength.value = layerStrength(index, particleDensity);
      });
    },
  };
}
