import {
  EdgesGeometry,
  Group,
  IcosahedronGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  Scene,
  ShaderMaterial,
  AdditiveBlending,
  DoubleSide,
  type PerspectiveCamera,
  type WebGLRenderer,
} from "three";
import { FRESNEL_FRAGMENT, FRESNEL_VERTEX } from "../shaders/fresnel.glsl";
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
const NEBULA_PARTICLES = 6000;
const NEBULA_SEED = 0x6d61;

/** Hero: tinh vân ~6k hạt + khối 20 mặt kính (fresnel), parallax chuột ±3°. */
export function createHeroScene(): BackdropScene {
  const scene = new Scene();
  const root = new Group();
  scene.add(root);
  let renderer: WebGLRenderer | null = null;
  let camera: PerspectiveCamera | null = null;
  let lastT = 0;
  let smooth = { x: 0, y: 0 };

  const nebulaMaterial = createParticleMaterial({ size: 8, fog: 0.04 });
  const nebula = createPoints(createNebulaGeometry(NEBULA_PARTICLES, NEBULA_SEED), nebulaMaterial);
  nebula.rotation.x = -0.4;
  root.add(nebula);

  const coreGeometry = new IcosahedronGeometry(1.35, 1);
  const glass = new ShaderMaterial({
    vertexShader: FRESNEL_VERTEX,
    fragmentShader: FRESNEL_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    uniforms: { uTime: { value: 0 } },
  });
  const core = new Mesh(coreGeometry, glass);
  const edges = new LineSegments(
    new EdgesGeometry(coreGeometry),
    new LineBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.35, blending: AdditiveBlending, depthWrite: false }),
  );
  core.add(edges);
  root.add(core);

  return {
    init(r, size) {
      renderer = r;
      camera = createCamera(size, CAMERA_Z);
      nebulaMaterial.uniforms.uPx.value = r.getPixelRatio();
    },
    frame(tMs, pointer: Pointer) {
      if (!renderer || !camera) return;
      const dt = Math.min((tMs - lastT) / 1000, 0.1);
      lastT = tMs;
      const t = tMs / 1000;
      smooth = { x: easeToward(smooth.x, pointer.x, dt), y: easeToward(smooth.y, pointer.y, dt) };
      root.rotation.y = smooth.x * PARALLAX_RAD;
      root.rotation.x = smooth.y * PARALLAX_RAD;
      nebula.rotation.y = t * 0.035;
      core.rotation.y = t * 0.12;
      core.rotation.x = t * 0.07;
      core.scale.setScalar(1 + Math.sin(t * 0.6) * 0.025);
      nebulaMaterial.uniforms.uTime.value = t;
      glass.uniforms.uTime.value = t;
      renderer.render(scene, camera);
    },
    resize(size: SceneSize) {
      if (camera) fitCamera(camera, size, CAMERA_Z);
      if (renderer) nebulaMaterial.uniforms.uPx.value = renderer.getPixelRatio();
    },
    dispose() {
      disposeTree(scene);
      scene.clear();
      renderer = null;
      camera = null;
    },
  };
}
