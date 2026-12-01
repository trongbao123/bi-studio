import { Scene, type PerspectiveCamera, type WebGLRenderer } from "three";
import {
  allocParticles,
  createCamera,
  createParticleMaterial,
  createPoints,
  createRandom,
  disposeTree,
  fitCamera,
  toGeometry,
  type BackdropScene,
  type Pointer,
  type SceneSize,
} from "./shared";

const CAMERA_Z = 8;
const FREE_PARTICLES = 1300;
const FLOOR_SPAN = 40;
const FLOOR_Y = -3;
const FLOOR_HALF_WIDTH = 20;
const LONGITUDINAL_LINES = 21;
const LONGITUDINAL_DOT_STEP = 0.8;
const CROSS_LINE_STEP = 4;
const CROSS_DOT_STEP = 0.8;
const SEED = 0x616d;

interface FloorDot {
  x: number;
  z: number;
}

/** Lưới sàn dạng chấm: các đường dọc (trôi theo z) cắt các đường ngang cách đều. */
function floorDots(): FloorDot[] {
  const dots: FloorDot[] = [];
  const lineGap = (FLOOR_HALF_WIDTH * 2) / (LONGITUDINAL_LINES - 1);
  for (let line = 0; line < LONGITUDINAL_LINES; line++) {
    for (let z = 0; z < FLOOR_SPAN; z += LONGITUDINAL_DOT_STEP) dots.push({ x: -FLOOR_HALF_WIDTH + line * lineGap, z: z - FLOOR_SPAN / 2 });
  }
  for (let z = 0; z < FLOOR_SPAN; z += CROSS_LINE_STEP) {
    for (let x = -FLOOR_HALF_WIDTH; x <= FLOOR_HALF_WIDTH; x += CROSS_DOT_STEP) dots.push({ x, z: z - FLOOR_SPAN / 2 });
  }
  return dots;
}

/** Một geometry duy nhất: hạt tự do (kind 0) + lưới sàn dạng chấm trôi về phía camera (kind 1). */
function createAmbientGeometry() {
  const rand = createRandom(SEED);
  const dots = floorDots();
  const b = allocParticles(FREE_PARTICLES + dots.length);
  for (let i = 0; i < FREE_PARTICLES; i++) {
    b.positions[i * 3] = (rand() - 0.5) * 30;
    b.positions[i * 3 + 1] = (rand() - 0.5) * 14;
    b.positions[i * 3 + 2] = -22 + rand() * 26;
    b.seeds.set([rand(), rand(), rand(), rand()], i * 4);
  }
  dots.forEach((dot, n) => {
    const i = FREE_PARTICLES + n;
    b.positions.set([dot.x, FLOOR_Y, dot.z], i * 3);
    b.seeds.set([0.5, rand(), 0.3, 0.1 + (Math.abs(dot.x) / FLOOR_HALF_WIDTH) * 0.8], i * 4);
    b.kinds[i] = 1;
  });
  return toGeometry(b);
}

/** Ambient: nền trôi chậm cho các trang làm việc. 1 draw call, engine cắt còn 30fps. */
export function createAmbientScene(): BackdropScene {
  const scene = new Scene();
  let renderer: WebGLRenderer | null = null;
  let camera: PerspectiveCamera | null = null;

  const material = createParticleMaterial({ size: 5.5, fog: 0.03, drift: 0.9, floorSpan: FLOOR_SPAN });
  const field = createPoints(createAmbientGeometry(), material);
  scene.add(field);

  return {
    init(r, size) {
      renderer = r;
      camera = createCamera(size, CAMERA_Z);
      camera.position.y = 0.4;
      material.uniforms.uPx.value = r.getPixelRatio();
    },
    frame(tMs, pointer: Pointer) {
      if (!renderer || !camera) return;
      const t = tMs / 1000;
      material.uniforms.uTime.value = t;
      field.rotation.y = Math.sin(t * 0.05) * 0.12 + pointer.x * 0.02;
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
