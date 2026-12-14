import type { RealmId } from "@/lib/scene3d/xianxia/realm";

type OverrideEntry = { readonly realm: RealmId };

const entries: OverrideEntry[] = [];
const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of [...listeners]) listener();
}

/**
 * Ép nền 3D dùng cõi `realm` bất kể route (vd trang lỗi dùng Dung nham); trả hàm gỡ.
 *
 * @remarks Lần đẩy còn sống mới nhất thắng; gỡ lần thứ hai là vô hại.
 */
export function pushRealmOverride(realm: RealmId): () => void {
  const entry: OverrideEntry = { realm };
  entries.push(entry);
  notifyListeners();

  return () => {
    const index = entries.indexOf(entry);
    if (index < 0) return;

    entries.splice(index, 1);
    notifyListeners();
  };
}

/** Cõi đang bị ép (lần đẩy còn sống mới nhất), hoặc `null` khi không ai ép. */
export function currentRealmOverride(): RealmId | null {
  return entries.at(-1)?.realm ?? null;
}

/** Đăng ký nghe thay đổi override; trả hàm huỷ đăng ký. */
export function subscribeRealmOverride(listener: () => void): () => void {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}
