import type { PathMix, Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { dragonSpine, flightPoint } from "@/lib/scene3d/xianxia/flight-path";

const VEC3_STRIDE = 3;

/** Bộ đệm gom xương sống: `total` cộng dồn có trọng số, `part` chứa xương sống của từng đường đơn. */
export type SpineBuffers = { total: Float64Array; part: Float32Array };

/** Cộng xương sống có trọng số của từng phần tử vào `buffers.total`; lồng đệ quy, không cấp phát. */
export function accumulateSpine(mix: PathMix, spineSpec: SpineSpec, buffers: SpineBuffers, scale: number): void {
  const { tSec, segments, spacing } = spineSpec;
  for (const entry of mix) {
    const weight = entry.weight * scale;
    if ("mix" in entry) {
      accumulateSpine(entry.mix, spineSpec, buffers, weight);
      continue;
    }
    dragonSpine(entry.path, tSec, buffers.part, spacing);
    for (let index = 0; index < VEC3_STRIDE * segments; index++) buffers.total[index] += buffers.part[index] * weight;
  }
}

export type SpineSpec = { tSec: number; segments: number; spacing: number };

export function mixHead(mix: PathMix, tSec: number, scale: number, head: Vec3): Vec3 {
  for (const entry of mix) {
    const weight = entry.weight * scale;
    if ("mix" in entry) {
      mixHead(entry.mix, tSec, weight, head);
      continue;
    }
    const point = flightPoint(entry.path, tSec);
    for (let axis = 0; axis < VEC3_STRIDE; axis++) head[axis] += point[axis] * weight;
  }
  return head;
}
