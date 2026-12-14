import { realmForPath, type RealmChoice, type RealmId } from "@/lib/scene3d/xianxia/realm";
import { posterUrl } from "@/lib/scene3d/xianxia/poster";
import type { Tier } from "./tier";

/** Nền hiển thị: có dựng canvas 3D hay không, và poster nằm dưới làm nền; `null` = trang làm việc, không nền. */
export type BackdropView = {
  /** Có dựng canvas 3D hay không. */
  canvas: boolean;
  /** Poster nằm dưới canvas; `null` khi trang làm việc không có nền. */
  posterUrl: string | null;
};

export type BackdropInput = {
  pathname: string;
  reducedMotion: boolean;
  fellBack: boolean;
  tier: Tier;
  /** Cõi ép từ trang đặc biệt (vd trang lỗi); `null` thì theo route. */
  override: RealmId | null;
};

/** Cõi nền thực dùng: cõi ép (không đứng yên) nếu có, không thì cõi theo route; `null` = không nền. */
export function effectiveRealmChoice(pathname: string, override: RealmId | null): RealmChoice | null {
  if (override) return { realm: override, still: false };

  return realmForPath(pathname);
}

/** Quyết định nền cho route: trang làm việc không nền; còn lại chỉ dựng canvas khi không giảm chuyển động, chưa rơi về poster và tier không phải poster. */
export function backdropView(input: BackdropInput): BackdropView {
  const choice = effectiveRealmChoice(input.pathname, input.override);
  if (!choice) return { canvas: false, posterUrl: null };

  const showsPosterOnly = input.reducedMotion || input.fellBack || input.tier === "poster";

  return { canvas: !showsPosterOnly, posterUrl: posterUrl(choice.realm) };
}
