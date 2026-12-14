import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Quaternion,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
  type IUniform,
} from "three";
import { createRandom } from "@/lib/scene3d/random";
import { LIGHT_FALLOFF, seabedHeight, SURFACE_Y } from "@/lib/scene3d/xianxia/realms/day-bien-layout";
import { markParticles } from "@/lib/scene3d/xianxia/realms/particles";
import { glslFloat, SEAWEED_FRAGMENT, SEAWEED_VERTEX } from "@/lib/scene3d/xianxia/shaders/underwater.glsl";

export const SEAWEED_COUNT = 500;

const UP = new Vector3(0, 1, 0);

const SEAWEED = {
  clumps: 34,
  spanX: [-46, 30],
  spanZ: [18, -96],
  clumpRadius: 2.8,
  height: [1.8, 5.2],
  width: 0.55,
  tipWidth: 0.05,
  blades: 3,
  segments: 10,
  sway: 0.95,
  root: [0.02, 0.14, 0.12],
  tip: [0.22, 0.85, 0.55],
} as const;

/** Một cụm lá rong: `blades` dải thuôn nhọn về ngọn, xoay đều quanh trục đứng để nhìn từ hướng nào cũng có bề dày. */
function seaweedGeometry(): BufferGeometry {
  const { blades, segments, width, tipWidth } = SEAWEED;
  const positions = new Float32Array(blades * (segments + 1) * 2 * 3);
  const indices: number[] = [];
  for (let blade = 0; blade < blades; blade += 1) {
    const yaw = (blade / blades) * Math.PI;
    const [dirX, dirZ] = [Math.cos(yaw), Math.sin(yaw)];
    for (let step = 0; step <= segments; step += 1) {
      const along = step / segments;
      const half = 0.5 * (width + (tipWidth - width) * Math.pow(along, 0.7)) * (1 + 0.35 * Math.sin(along * Math.PI));
      const at = ((blade * (segments + 1) + step) * 2) * 3;
      positions.set([-dirX * half, along, -dirZ * half, dirX * half, along, dirZ * half], at);
      if (step < segments) {
        const left = (blade * (segments + 1) + step) * 2;
        indices.push(left, left + 1, left + 2, left + 1, left + 3, left + 2);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

function placeSeaweed(mesh: InstancedMesh, phases: Float32Array, seed: number): void {
  const rand = createRandom(seed + 77);
  const matrix = new Matrix4();
  const orientation = new Quaternion();
  const clumps = Array.from({ length: SEAWEED.clumps }, () => ({
    x: SEAWEED.spanX[0] + (SEAWEED.spanX[1] - SEAWEED.spanX[0]) * rand(),
    z: SEAWEED.spanZ[0] + (SEAWEED.spanZ[1] - SEAWEED.spanZ[0]) * rand(),
  }));
  for (let index = 0; index < SEAWEED_COUNT; index += 1) {
    const clump = clumps[index % SEAWEED.clumps];
    const x = clump.x + (rand() - 0.5) * 2 * SEAWEED.clumpRadius;
    const z = clump.z + (rand() - 0.5) * 2 * SEAWEED.clumpRadius;
    const height = SEAWEED.height[0] + (SEAWEED.height[1] - SEAWEED.height[0]) * rand();
    orientation.setFromAxisAngle(UP, rand() * Math.PI);
    mesh.setMatrixAt(index, matrix.compose(new Vector3(x, seabedHeight(x, z) - 0.05, z), orientation, new Vector3(1, height, 1)));
    phases[index] = rand();
  }
}

/** Lớp rong instanced: gốc cắm vào đáy theo `seabedHeight`, lắc hoàn toàn trong vertex shader theo pha riêng từng cây; là lớp hạt `markParticles`. */
export function createSeaweed(seed: number, time: IUniform<number>): InstancedMesh {
  const geometry = seaweedGeometry();
  const phases = new Float32Array(SEAWEED_COUNT);
  const material = new ShaderMaterial({
    vertexShader: SEAWEED_VERTEX,
    fragmentShader: SEAWEED_FRAGMENT,
    uniforms: { ...UniformsUtils.merge([UniformsLib.fog]), uTime: time, uRootColor: { value: new Vector3(...SEAWEED.root) }, uTipColor: { value: new Vector3(...SEAWEED.tip) } },
    defines: { SURFACE_Y: glslFloat(SURFACE_Y), LIGHT_FALLOFF: glslFloat(LIGHT_FALLOFF), SWAY_AMPLITUDE: glslFloat(SEAWEED.sway) },
    side: DoubleSide,
    fog: true,
  });
  const mesh = new InstancedMesh(geometry, material, SEAWEED_COUNT);
  placeSeaweed(mesh, phases, seed);
  geometry.setAttribute("aPhase", new InstancedBufferAttribute(phases, 1));
  mesh.name = "seaweed";
  mesh.frustumCulled = false;
  return markParticles(mesh, SEAWEED_COUNT);
}
