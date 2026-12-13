import type { BufferGeometry, InstancedMesh, Material, Object3D, ShaderMaterial, Texture } from "three";

const TEXTURE_SLOTS = ["map", "bumpMap", "emissiveMap", "alphaMap", "normalMap"] as const;

function materialsOf(material: Material | Material[] | undefined): Material[] {
  if (!material) return [];
  return Array.isArray(material) ? material : [material];
}

function collectDisposables(disposables: Set<{ dispose(): void }>): (node: Object3D) => void {
  return (node) => {
    const holder = node as { geometry?: BufferGeometry; material?: Material | Material[] };
    if (holder.geometry) disposables.add(holder.geometry);
    for (const material of materialsOf(holder.material)) {
      disposables.add(material);
      for (const uniform of Object.values((material as ShaderMaterial).uniforms ?? {})) {
        if ((uniform.value as Texture | null)?.isTexture) disposables.add(uniform.value as Texture);
      }
      for (const slot of TEXTURE_SLOTS) {
        const texture = (material as unknown as Record<string, Texture | null | undefined>)[slot];
        if (texture?.isTexture) disposables.add(texture);
      }
    }
    if ((node as InstancedMesh).isInstancedMesh) disposables.add(node as InstancedMesh);
  };
}

/** Giải phóng mọi geometry, material và texture trong các cây `roots`, mỗi đối tượng đúng một lần (kể cả khi bản lật dùng chung geometry). */
export function disposeTrees(roots: readonly Object3D[]): void {
  const disposables = new Set<{ dispose(): void }>();
  roots.forEach((root) => root.traverse(collectDisposables(disposables)));
  disposables.forEach((item) => item.dispose());
}
