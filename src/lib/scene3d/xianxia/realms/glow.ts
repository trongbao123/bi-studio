import { AdditiveBlending, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, ShaderMaterial, type IUniform } from "three";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { GLOW_FRAGMENT, GLOW_VERTEX } from "@/lib/scene3d/xianxia/shaders/glow.glsl";

/** Một quầng sáng: tâm thế giới, bán kính thế giới và màu HDR (trên ngưỡng bloom thì toả sáng). */
export type GlowItem = { position: Vec3; size: number; color: Vec3 };

const TINT_STRIDE = 4;
const GLOW_RENDER_ORDER = 3;

/**
 * Các quầng sáng cộng màu, luôn quay mặt về camera, vẽ bằng một lệnh `InstancedMesh`.
 * Phần tử đầu danh sách là phần tử quan trọng nhất: `setVisibleFraction` chỉ cắt từ đuôi.
 */
export function createGlowSprites(items: readonly GlowItem[], timeUniform: IUniform<number>): InstancedMesh {
  const geometry = new PlaneGeometry(2, 2);
  const tints = new Float32Array(items.length * TINT_STRIDE);
  const material = new ShaderMaterial({
    vertexShader: GLOW_VERTEX,
    fragmentShader: GLOW_FRAGMENT,
    uniforms: { uTime: timeUniform },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const mesh = new InstancedMesh(geometry, material, items.length);
  const placer = new Matrix4();
  items.forEach((item, index) => {
    mesh.setMatrixAt(index, placer.makeTranslation(...item.position));
    tints.set([...item.color, item.size], index * TINT_STRIDE);
  });
  geometry.setAttribute("aTint", new InstancedBufferAttribute(tints, TINT_STRIDE));
  mesh.frustumCulled = false;
  mesh.renderOrder = GLOW_RENDER_ORDER;
  mesh.userData.total = items.length;
  return mesh;
}

/** Hiện `fraction` (0..1) số quầng sáng đầu danh sách, tối thiểu 1 khi có phần tử. */
export function setVisibleFraction(mesh: InstancedMesh, fraction: number): void {
  const total = mesh.userData.total as number;
  mesh.count = total === 0 ? 0 : Math.max(1, Math.round(total * fraction));
}
