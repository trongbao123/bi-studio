import { AmbientLight, Color, DataTexture, DirectionalLight, LinearFilter, PerspectiveCamera, RGBAFormat, Scene, SRGBColorSpace, UnsignedByteType } from "three";
import type { XianxiaActor } from "@/lib/scene3d/xianxia/actor";
import { createDragon } from "@/lib/scene3d/xianxia/dragon";
import type { FlightPath } from "@/lib/scene3d/xianxia/flight-path";

export type ActorStage = {
  scene: Scene;
  camera: PerspectiveCamera;
  update(tSec: number): void;
  addActor(actor: XianxiaActor): void;
  dispose(): void;
};

const CAMERA_FOV_DEG = 38;
const CAMERA_POSITION = [0, 2, 34] as const;
const CAMERA_TARGET = [0, 1, 0] as const;
const CAMERA_NEAR = 0.1;
const CAMERA_FAR = 400;
const SKY_STOPS = ["#02060f", "#0a1730", "#17335c", "#2b3f66"] as const;
const SKY_TEXTURE_HEIGHT = 64;
const KEY_LIGHT = { color: "#ffc98a", intensity: 2.4, position: [8, 10, 12] as const };
const RIM_LIGHT = { color: "#7fb4ff", intensity: 1.6, position: [-10, 4, -8] as const };
const AMBIENT_LIGHT = { color: "#3a4a78", intensity: 0.8 };
const DRAGON_PATH: FlightPath = { center: [0, 1, 0], radius: [11, 4.5, 5], speed: 4.2, seed: 7 };

function hexToRgb(hex: string): [number, number, number] {
  const color = new Color(hex);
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

/** Gradient đứng xanh đêm → xanh chân trời, dựng bằng dữ liệu thô nên chạy được cả ngoài trình duyệt. */
function buildSkyTexture(): DataTexture {
  const skyPixels = new Uint8Array(SKY_TEXTURE_HEIGHT * 4);
  for (let row = 0; row < SKY_TEXTURE_HEIGHT; row++) {
    const [red, green, blue] = sampleSkyColor(row / (SKY_TEXTURE_HEIGHT - 1));
    skyPixels.set([Math.round(red), Math.round(green), Math.round(blue), 255], row * 4);
  }
  const texture = new DataTexture(skyPixels, 1, SKY_TEXTURE_HEIGHT, RGBAFormat, UnsignedByteType);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Sân khấu tối thiểu: nền trời đục, đèn chính ấm + đèn viền lạnh, rồng bay trước camera. */
export function createActorStage(opts: { seed: number; aspect: number }): ActorStage {
  const scene = new Scene();
  const sky = buildSkyTexture();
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
  addActor(createDragon({ path: { ...DRAGON_PATH, seed: DRAGON_PATH.seed + opts.seed } }));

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
