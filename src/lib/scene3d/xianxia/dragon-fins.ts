import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, type ShaderMaterial } from "three";
import { bodyRadiusAt, type SpinePose } from "@/lib/scene3d/xianxia/dragon-shape";
import type { Registry } from "@/lib/scene3d/xianxia/dragon-head";

const ROWS_PER_NODE = 3;
const FIN_HEIGHT_RADII = 3.1;
const RIB_SPACING = 1.3;
const SWEEP_BACK = 0.55;
const SCALLOP_DEPTH = 0.3;
const ROOT_LIFT_RADII = 0.8;
const HEAD_RAMP_FRACTION = 0.05;
const VERTEX_STRIDE = 3;
const ROW_V = [0, 0.5, 1] as const;

export type DorsalFin = { mesh: Mesh; update(pose: SpinePose, spacing: number, tSec: number): void };

function finHeightAt(fraction: number, radius: number, ribPhase: number): number {
  const crest = 1 + 0.7 * Math.exp(-Math.pow((fraction - 0.14) / 0.16, 2));
  const ramp = Math.min(1, fraction / HEAD_RAMP_FRACTION);
  const rib = 1 - SCALLOP_DEPTH * (0.5 - 0.5 * Math.cos(2 * Math.PI * ribPhase));
  return radius * FIN_HEIGHT_RADII * crest * Math.pow(1 - fraction, 0.5) * ramp * rib;
}

function buildIndices(capacity: number): number[] {
  const indices: number[] = [];
  for (let node = 0; node < capacity - 1; node++) {
    for (let row = 0; row < ROWS_PER_NODE - 1; row++) {
      const near = node * ROWS_PER_NODE + row;
      const far = near + ROWS_PER_NODE;
      indices.push(near, far, near + 1, near + 1, far, far + 1);
    }
  }
  return indices;
}

/** Vây lưng một dải liền: mỗi nút ba đỉnh (gốc, giữa, mép), chiều cao có gân và lõm mép theo từng gân, ghi lại mỗi khung vào bộ đệm cố định. */
export function createDorsalFin(capacity: number, material: ShaderMaterial, registry: Registry): DorsalFin {
  const positions = new Float32Array(capacity * ROWS_PER_NODE * VERTEX_STRIDE);
  const uvs = new Float32Array(capacity * ROWS_PER_NODE * 2);
  const geometry = new BufferGeometry();
  const positionAttribute = new BufferAttribute(positions, VERTEX_STRIDE);
  positionAttribute.setUsage(DynamicDrawUsage);
  geometry.setAttribute("position", positionAttribute);
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setIndex(buildIndices(capacity));
  registry.geometries.push(geometry);
  const mesh = new Mesh(geometry, material);
  mesh.name = "dragon-dorsal-fin";
  mesh.frustumCulled = false;

  let uvSpacing = Number.NaN;
  const uvAttribute = geometry.getAttribute("uv");

  return {
    mesh,
    update(pose, spacing, tSec) {
      const writeUv = spacing !== uvSpacing;
      uvSpacing = spacing;
      const { spine, frames, visible } = pose;
      for (let node = 0; node < visible; node++) {
        const fraction = node / Math.max(1, visible - 1);
        const radius = bodyRadiusAt(fraction);
        const ribPhase = (node * spacing) / RIB_SPACING;
        const height = finHeightAt(fraction, radius, ribPhase) * (1 + 0.08 * Math.sin(tSec * 3 - node * 0.45));
        const flutter = 0.12 * height * Math.sin(tSec * 2.2 - node * 0.3);
        const at = VERTEX_STRIDE * node;
        for (let row = 0; row < ROWS_PER_NODE; row++) {
          const along = ROW_V[row];
          const slot = node * ROWS_PER_NODE + row;
          for (let axis = 0; axis < VERTEX_STRIDE; axis++) {
            const root = spine[at + axis] + frames.up[at + axis] * radius * ROOT_LIFT_RADII;
            const lift = frames.up[at + axis] * height * along;
            const sweep = -frames.forward[at + axis] * height * SWEEP_BACK * along * along;
            const sway = frames.side[at + axis] * flutter * along;
            positions[slot * VERTEX_STRIDE + axis] = root + lift + sweep + sway;
          }
          if (writeUv) {
            uvs[slot * 2] = ribPhase;
            uvs[slot * 2 + 1] = along;
          }
        }
      }
      geometry.setDrawRange(0, (visible - 1) * (ROWS_PER_NODE - 1) * 6);
      positionAttribute.needsUpdate = true;
      if (writeUv) uvAttribute.needsUpdate = true;
    },
  };
}
