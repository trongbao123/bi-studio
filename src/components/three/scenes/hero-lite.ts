import { Scene, type PerspectiveCamera, type WebGLRenderer } from "three";
import { createNebulaGeometry } from "./nebula";
import {
  PARALLAX_RAD,
  createCamera,
  createParticleMaterial,
  createPoints,
  disposeTree,
  easeToward,
  fitCamera,
  type BackdropScene,
  type Pointer,
  type SceneSize,
} from "./shared";

const CAMERA_Z = 9;
const NEBULA_PARTICLES = 2000;
const NEBULA_SEED = 0x6c69;

/** Hero-lite (trang chủ): chỉ tinh vân 2k hạt, không khối kính — 1 draw call. */
export function createHeroLiteScene(): BackdropScene {
  const scene = new Scene();
  let renderer: WebGLRenderer | null = null;
  let camera: PerspectiveCamera | null = null;
  let lastT = 0;
  let smooth = { x: 0, y: 0 };

  const material = createParticleMaterial({ size: 9, fog: 0.045 });
  const nebula = createPoints(createNebulaGeometry(NEBULA_PARTICLES, NEBULA_SEED), material);
  nebula.rotation.x = -0.45;
  scene.add(nebula);

  return {
    init(r, size) {
      renderer = r;
      camera = createCamera(size, CAMERA_Z);
      material.uniforms.uPx.value = r.getPixelRatio();
    },
    frame(tMs, pointer: Pointer) {
      if (!renderer || !camera) return;
      const dt = Math.min((tMs - lastT) / 1000, 0.1);
      lastT = tMs;
      smooth = { x: easeToward(smooth.x, pointer.x, dt), y: easeToward(smooth.y, pointer.y, dt) };
      nebula.rotation.y = (tMs / 1000) * 0.03 + smooth.x * PARALLAX_RAD;
      nebula.rotation.z = smooth.y * PARALLAX_RAD;
      material.uniforms.uTime.value = tMs / 1000;
      renderer.render(scene, camera);
    },
    resize(size: SceneSize) {
      if (camera) fitCamera(camera, size, CAMERA_Z);
      if (renderer) material.uniforms.uPx.value = renderer.getPixelRatio();
    },
    dispose() {
      disposeTree(scene);
      scene.clear();
      renderer = null;
      camera = null;
    },
  };
}
