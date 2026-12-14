import type { Group, InstancedMesh, Mesh } from "three";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";

/** Hộp trục chuẩn trong không gian cõi; mọi vị trí của một lớp hạt nằm trong hộp của nó. */
export type Box = { readonly min: Vec3; readonly max: Vec3 };

/** Khí quyển của một cõi: nhóm hạt/hiệu ứng, cập nhật theo t tuyệt đối, chất lượng và dọn dẹp. */
export type Atmosphere = {
  readonly group: Group;
  update(tSec: number): void;
  setQuality(q: RenderQuality): void;
  dispose(): void;
};

/** Số hạt hiện = `round(base × density)`. */
export function visibleCount(base: number, particleDensity: number): number {
  return Math.round(base * particleDensity);
}

/** Khoá `userData` lưu số hạt gốc của một lớp hạt instanced. */
export const PARTICLE_BASE_KEY = "particleBase";

/** Đánh dấu lớp hạt instanced có `base` hạt ở mật độ 1; số hạt hiện phải bằng `visibleCount(base, particleDensity)`. */
export function markParticles(mesh: InstancedMesh, base: number): InstancedMesh {
  mesh.userData[PARTICLE_BASE_KEY] = base;
  return mesh;
}

/** Khoá `userData` đánh dấu lớp trong suốt lớn phủ gần kín màn. */
export const LAYER_KEY = "densityLayer";

/** Đánh dấu lớp trong suốt lớn: phải mỏng đi khi `particleDensity` giảm. */
export function markLayer(mesh: Mesh): Mesh {
  mesh.userData[LAYER_KEY] = true;
  return mesh;
}
