import { realmForPath, type RealmChoice, type RealmId } from "@/lib/scene3d/xianxia/realm";
import { posterUrl } from "@/lib/scene3d/xianxia/poster";
import type { Tier } from "./tier";

/** Nền hiển thị: có dựng canvas 3D hay không, và poster luôn nằm dưới làm nền. */
export type BackdropView = { canvas: boolean; posterUrl: string };

export type BackdropInput = {
  pathname: string;
  reducedMotion: boolean;
  fellBack: boolean;
  tier: Tier;
  /** Cõi ép từ trang đặc biệt (vd trang lỗi); `null` thì theo route. */
  override: RealmId | null;
};

/** Cõi nền thực dùng: cõi ép (không đứng yên) nếu có, không thì cõi theo route. */
export function effectiveRealmChoice(pathname: string, override: RealmId | null): RealmChoice {
  if (override) return { realm: override, still: false };

  return realmForPath(pathname);
}

/** Quyết định nền cho route: chỉ dựng canvas khi không giảm chuyển động, chưa rơi về poster và tier không phải poster. */
export function backdropView(input: BackdropInput): BackdropView {
  const poster = posterUrl(effectiveRealmChoice(input.pathname, input.override).realm);
  const showsPosterOnly = input.reducedMotion || input.fellBack || input.tier === "poster";
  return { canvas: !showsPosterOnly, posterUrl: poster };
}
