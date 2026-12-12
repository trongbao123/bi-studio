import { AdditiveBlending, Color, InstancedMesh, Mesh, MeshStandardMaterial, ShaderMaterial, type IUniform, type Material, type Object3D } from "three";
import { MIRROR_FRAGMENT, MIRROR_VERTEX } from "@/lib/scene3d/xianxia/shaders/water.glsl";

const MIRROR_RENDER_ORDER = 2;
const SOLID_STRENGTH = 0.95;
const SOLID_DARKEN = 0.7;
const LIGHT_STRENGTH = 0.9;
const LIGHT_DIM = 0.8;

function mirrorMaterial(source: Material, timeUniform: IUniform<number>): ShaderMaterial {
  const isSolid = source instanceof MeshStandardMaterial;
  const tint = new Color(1, 1, 1);
  if (isSolid) tint.copy(source.vertexColors ? tint : source.color).multiplyScalar(SOLID_DARKEN);
  else tint.copy(lightColorOf(source)).multiplyScalar(LIGHT_DIM);
  const material = new ShaderMaterial({
    vertexShader: MIRROR_VERTEX,
    fragmentShader: MIRROR_FRAGMENT,
    uniforms: { uTime: timeUniform, uTint: { value: tint }, uStrength: { value: isSolid ? SOLID_STRENGTH : LIGHT_STRENGTH } },
    vertexColors: isSolid && source.vertexColors,
    transparent: true,
    depthWrite: false,
  });
  if (!isSolid) material.blending = AdditiveBlending;
  return material;
}

function lightColorOf(material: Material): Color {
  const uniforms = (material as ShaderMaterial).uniforms;
  if (uniforms?.uColor) return uniforms.uColor.value as Color;
  return (material as unknown as { color: Color }).color;
}

/**
 * Bản lật dưới mặt hồ của một nhóm công trình: nhân bản cây đối tượng, giữ nguyên geometry, thay vật liệu bằng vật liệu phản chiếu
 * (bề mặt đặc → tối, nhoè theo gợn; vật liệu phát sáng → cộng sáng). Đặt kết quả trong nhóm có `scale.y = -1`.
 *
 * @param skipNames Tên các nút bỏ khỏi bản lật, vd. khối đá chìm một nửa dưới nước (lật lên sẽ nhô trên mặt hồ).
 */
export function createMirror(source: Object3D, timeUniform: IUniform<number>, skipNames: readonly string[] = []): Object3D {
  const clone = source.clone(true);
  clone.name = `${source.name}-mirror`;
  skipNames.forEach((name) => clone.getObjectByName(name)?.removeFromParent());
  const cache = new Map<Material, ShaderMaterial>();
  clone.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const original = node.material as Material;
    if (!cache.has(original)) cache.set(original, mirrorMaterial(original, timeUniform));
    node.material = cache.get(original)!;
    node.renderOrder = MIRROR_RENDER_ORDER;
    node.frustumCulled = false;
    if (node instanceof InstancedMesh) node.instanceMatrix.needsUpdate = true;
  });
  return clone;
}
