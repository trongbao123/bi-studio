import type { BufferGeometry, InstancedMesh, Material, Object3D, ShaderMaterial, Texture } from "three";
import { isShared } from "@/lib/scene3d/xianxia/realms/shared-assets";

const TEXTURE_SLOTS = ["map", "bumpMap", "emissiveMap", "alphaMap", "normalMap"] as const;

type Asset = { dispose(): void; userData: Record<string, unknown> };

function materialsOf(material: Material | Material[] | undefined): Material[] {
  if (!material) return [];
  return Array.isArray(material) ? material : [material];
}

function collectAssetsOf(assets: Set<Asset>): (node: Object3D) => void {
  return (node) => {
    const holder = node as { geometry?: BufferGeometry; material?: Material | Material[] };
    if (holder.geometry) assets.add(holder.geometry);
    for (const material of materialsOf(holder.material)) {
      assets.add(material);
      for (const uniform of Object.values((material as ShaderMaterial).uniforms ?? {})) {
        if ((uniform.value as Texture | null)?.isTexture) assets.add(uniform.value as Texture);
      }
      for (const slot of TEXTURE_SLOTS) {
        const texture = (material as unknown as Record<string, Texture | null | undefined>)[slot];
        if (texture?.isTexture) assets.add(texture);
      }
    }
  };
}

/** Mọi geometry, material và texture (slot vật liệu + uniform) trong các cây `roots`, mỗi đối tượng một lần, kể cả tài sản dùng chung. */
export function collectTreeAssets(roots: readonly Object3D[]): Asset[] {
  const assets = new Set<Asset>();
  roots.forEach((root) => root.traverse(collectAssetsOf(assets)));
  return [...assets];
}

/**
 * Giải phóng mọi geometry, material, texture và InstancedMesh trong các cây `roots`, mỗi đối tượng đúng một lần
 * (kể cả khi bản lật dùng chung geometry); tài sản dùng chung (`isShared`) được giữ nguyên.
 */
export function disposeTrees(roots: readonly Object3D[]): void {
  const disposables = new Set<Asset>(collectTreeAssets(roots));
  roots.forEach((root) =>
    root.traverse((node) => {
      if ((node as InstancedMesh).isInstancedMesh) disposables.add(node as InstancedMesh);
    }),
  );
  disposables.forEach((item) => {
    if (!isShared(item)) item.dispose();
  });
}
