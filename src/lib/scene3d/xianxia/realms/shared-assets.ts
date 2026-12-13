/** Khoá `userData` đánh dấu tài sản dùng chung giữa các cõi: realm không được dispose. */
export const SHARED_ASSET_KEY = "sharedAsset";

type Disposable = { dispose(): void; userData: Record<string, unknown> };

const cache = new Map<string, Disposable>();

/** Đánh dấu `asset` là tài sản dùng chung. */
export function markShared<T extends { userData: Record<string, unknown> }>(asset: T): T {
  asset.userData[SHARED_ASSET_KEY] = true;
  return asset;
}

/** Tài sản đã được đánh dấu dùng chung chưa; đối tượng thiếu `userData` coi là chưa. */
export function isShared(asset: { userData?: Record<string, unknown> }): boolean {
  return asset.userData?.[SHARED_ASSET_KEY] === true;
}

/**
 * Tài sản dựng một lần theo khoá và dùng chung giữa các cõi (cache cấp module).
 *
 * @remarks Chủ sở hữu là module: realm không dispose, `releaseSharedAssets` (do world gọi khi dispose) giải phóng.
 */
export function sharedAsset<T extends Disposable>(key: string, build: () => T): T {
  const cached = cache.get(key);
  if (cached) return cached as T;
  const asset = markShared(build());
  cache.set(key, asset);
  return asset;
}

/** Dispose mọi tài sản dùng chung đã cache đúng 1 lần rồi xoá cache; lần `sharedAsset` sau dựng mới. */
export function releaseSharedAssets(): void {
  for (const asset of cache.values()) asset.dispose();
  cache.clear();
}
