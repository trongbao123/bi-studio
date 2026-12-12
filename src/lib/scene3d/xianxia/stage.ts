import { AmbientLight, Color, DataTexture, DirectionalLight, LinearFilter, PerspectiveCamera, RGBAFormat, Scene, SRGBColorSpace, UnsignedByteType, type Object3D } from "three";
import type { XianxiaActor } from "@/lib/scene3d/xianxia/actor";
import { createRandom } from "@/lib/scene3d/random";
import { createDragon } from "@/lib/scene3d/xianxia/dragon";
import { createModelDragon } from "@/lib/scene3d/xianxia/dragon-model";
import type { FlightPath } from "@/lib/scene3d/xianxia/flight-path";
import { createPhoenix } from "@/lib/scene3d/xianxia/phoenix";

export type ActorStage = {
  scene: Scene;
  camera: PerspectiveCamera;
  update(tSec: number): void;
  addActor(actor: XianxiaActor): void;
  dispose(): void;
};

const CAMERA_FOV_DEG = 38;
const CAMERA_POSITION = [0, 2, 30] as const;
const CAMERA_TARGET = [0, 1, 0] as const;
const CAMERA_NEAR = 0.1;
const CAMERA_FAR = 400;
export const SKY_WIDTH = 1280;
export const SKY_HEIGHT = 720;
const SKY_STOPS = ["#080b2a", "#161a5c", "#2d2f86", "#4b4398"] as const;
const MOON = { x: 0.7, y: 0.2, glowRadius: 0.2, discRadius: 0.035, color: [205, 216, 255] } as const;
const STAR_COUNT = 110;
const STAR_REGION = 0.75;
const KEY_LIGHT = { color: "#ffc98a", intensity: 2.4, position: [8, 10, 12] as const };
const RIM_LIGHT = { color: "#7fb4ff", intensity: 1.6, position: [-10, 4, -8] as const };
const AMBIENT_LIGHT = { color: "#3a4a78", intensity: 0.8 };
/** Rồng bay vòng lớn phía sau, phượng vòng nhỏ phía trước: hai đường không bao giờ cắt nhau trong khung hình. */
export const STAGE_DRAGON_PATH: FlightPath = { center: [0, -1.5, -4], radius: [15, 5, 3], speed: 4.2, seed: 7 };
export const STAGE_PHOENIX_PATH: FlightPath = { center: [-2, 6.3, 5], radius: [7, 1.4, 3], speed: -4.6, seed: 11 };

function hexToRgb(hex: string): [number, number, number] {
  const color = new Color(hex).convertLinearToSRGB();
  return [color.r * 255, color.g * 255, color.b * 255];
}

function sampleSkyColor(v: number): [number, number, number] {
  const scaled = v * (SKY_STOPS.length - 1);
  const lower = Math.min(SKY_STOPS.length - 2, Math.floor(scaled));
  const mix = scaled - lower;
  const from = hexToRgb(SKY_STOPS[lower]);
  const to = hexToRgb(SKY_STOPS[lower + 1]);
  return [0, 1, 2].map((channel) => from[channel] + (to[channel] - from[channel]) * mix) as [number, number, number];
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function addMoon(pixels: Uint8Array): void {
  const centerX = MOON.x * SKY_WIDTH;
  const centerY = MOON.y * SKY_HEIGHT;
  for (let row = 0; row < SKY_HEIGHT; row++) {
    for (let column = 0; column < SKY_WIDTH; column++) {
      const distance = Math.hypot(column - centerX, row - centerY) / SKY_WIDTH;
      const glow = Math.exp(-Math.pow(distance / MOON.glowRadius, 2)) * 0.5;
      const disc = 0.78 * (1 - smoothstep(MOON.discRadius * 0.92, MOON.discRadius, distance));
      const strength = Math.max(glow, disc);
      for (let channel = 0; channel < 3; channel++) {
        const slot = (row * SKY_WIDTH + column) * 4 + channel;
        pixels[slot] = Math.min(255, pixels[slot] + (MOON.color[channel] - pixels[slot]) * strength);
      }
    }
  }
}

function addStars(pixels: Uint8Array, seed: number): void {
  const rand = createRandom(seed + 1234);
  for (let star = 0; star < STAR_COUNT; star++) {
    const column = 2 + Math.floor(rand() * (SKY_WIDTH - 4));
    const row = 2 + Math.floor(rand() * (SKY_HEIGHT * STAR_REGION - 4));
    const level = 140 + 115 * rand();
    const arms = rand() > 0.8 ? [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] : [[0, 0]];
    for (const [dx, dy] of arms) {
      const slot = ((row + dy) * SKY_WIDTH + column + dx) * 4;
      const arm = dx === 0 && dy === 0 ? 1 : 0.5;
      for (let channel = 0; channel < 3; channel++) pixels[slot + channel] = Math.max(pixels[slot + channel], level * arm);
    }
  }
}

/** Ảnh nền trời (RGBA, hàng 0 = đỉnh trời): gradient chàm → xanh tím, quầng trăng mờ, vài ngôi sao; thuần theo `seed`. */
export function buildSkyPixels(seed: number): Uint8Array {
  const pixels = new Uint8Array(SKY_WIDTH * SKY_HEIGHT * 4);
  for (let row = 0; row < SKY_HEIGHT; row++) {
    const [red, green, blue] = sampleSkyColor(row / (SKY_HEIGHT - 1));
    for (let column = 0; column < SKY_WIDTH; column++) {
      const slot = (row * SKY_WIDTH + column) * 4;
      pixels[slot] = Math.round(red);
      pixels[slot + 1] = Math.round(green);
      pixels[slot + 2] = Math.round(blue);
      pixels[slot + 3] = 255;
    }
  }
  addMoon(pixels);
  addStars(pixels, seed);
  return pixels;
}

function buildSkyTexture(seed: number): DataTexture {
  const topFirst = buildSkyPixels(seed);
  const bottomFirst = new Uint8Array(topFirst.length);
  const rowBytes = SKY_WIDTH * 4;
  for (let row = 0; row < SKY_HEIGHT; row++) bottomFirst.set(topFirst.subarray(row * rowBytes, (row + 1) * rowBytes), (SKY_HEIGHT - 1 - row) * rowBytes);
  const texture = new DataTexture(bottomFirst, SKY_WIDTH, SKY_HEIGHT, RGBAFormat, UnsignedByteType);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export type ActorStageOptions = { seed: number; aspect: number; dragonModel?: Object3D };

/**
 * Sân khấu tối thiểu: nền trời đục, đèn chính ấm + đèn viền lạnh, rồng và phượng bay trước camera.
 *
 * @param opts.dragonModel Mô hình GLB đã nạp cho rồng chính; bỏ trống thì dùng rồng thủ tục dự phòng.
 */
export function createActorStage(opts: ActorStageOptions): ActorStage {
  const scene = new Scene();
  const sky = buildSkyTexture(opts.seed);
  scene.background = sky;
  const camera = new PerspectiveCamera(CAMERA_FOV_DEG, opts.aspect, CAMERA_NEAR, CAMERA_FAR);
  camera.position.set(...CAMERA_POSITION);
  camera.lookAt(...CAMERA_TARGET);

  const key = new DirectionalLight(KEY_LIGHT.color, KEY_LIGHT.intensity);
  key.position.set(...KEY_LIGHT.position);
  const rim = new DirectionalLight(RIM_LIGHT.color, RIM_LIGHT.intensity);
  rim.position.set(...RIM_LIGHT.position);
  scene.add(key, rim, new AmbientLight(AMBIENT_LIGHT.color, AMBIENT_LIGHT.intensity));

  const actors: XianxiaActor[] = [];
  const addActor = (actor: XianxiaActor) => {
    actors.push(actor);
    scene.add(actor.object);
  };
  const dragonPath = { ...STAGE_DRAGON_PATH, seed: STAGE_DRAGON_PATH.seed + opts.seed };
  addActor(opts.dragonModel ? createModelDragon({ model: opts.dragonModel, path: dragonPath }) : createDragon({ path: dragonPath }));
  addActor(createPhoenix({ path: { ...STAGE_PHOENIX_PATH, seed: STAGE_PHOENIX_PATH.seed + opts.seed } }));

  return {
    scene,
    camera,
    update: (tSec) => actors.forEach((actor) => actor.update(tSec)),
    addActor,
    dispose() {
      actors.forEach((actor) => actor.dispose());
      sky.dispose();
    },
  };
}
