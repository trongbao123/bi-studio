/** Khoá `userData` đánh dấu tài sản dùng chung giữa các cõi: realm không được dispose. */
export const SHARED_ASSET_KEY = "sharedAsset";

type Disposable = { dispose(): void; userData: Record<string, unknown> };

const cache = new Map<string, Disposable>();
let holders = 0;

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
 * @remarks Chủ sở hữu là module: realm không dispose, `retainSharedAssets`/`releaseSharedAssets` (world giữ lúc dựng, nhả lúc dispose) đếm tham chiếu và giải phóng khi bên cuối nhả.
 */
export function sharedAsset<T extends Disposable>(key: string, build: () => T): T {
  const cached = cache.get(key);
  if (cached) return cached as T;
  const asset = markShared(build());
  cache.set(key, asset);
  return asset;
}

/** Một bên dùng (world) báo đang giữ cache; mỗi `retainSharedAssets` phải có đúng một `releaseSharedAssets`. */
export function retainSharedAssets(): void {
  holders += 1;
}

function disposeCachedAssets(): void {
  for (const asset of cache.values()) asset.dispose();
  cache.clear();
}

/**
 * Một bên dùng nhả cache; bên cuối cùng nhả thì dispose mọi tài sản đã cache đúng 1 lần rồi xoá cache (lần `sharedAsset` sau dựng mới).
 *
 * @throws Error khi chưa ai giữ: lần nhả không cặp sẽ trừ nhầm phần giữ của bên khác.
 */
export function releaseSharedAssets(): void {
  if (holders === 0) throw new Error("releaseSharedAssets: chưa ai giữ cache tài sản dùng chung");
  holders -= 1;
  if (holders === 0) disposeCachedAssets();
}

/** Chỉ dùng trong test: xả mọi tài sản đã cache (kể cả dựng ngoài world) và đưa số người giữ về 0. */
export function resetSharedAssetsForTest(): void {
  holders = 0;
  disposeCachedAssets();
}
