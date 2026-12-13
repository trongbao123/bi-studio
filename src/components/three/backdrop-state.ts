import { realmForPath } from "@/lib/scene3d/xianxia/realm";
import { posterUrl } from "@/lib/scene3d/xianxia/poster";
import type { Tier } from "./tier";

/** Nền hiển thị: có dựng canvas 3D hay không, và poster luôn nằm dưới làm nền. */
export type BackdropView = { canvas: boolean; posterUrl: string };

export type BackdropInput = {
  pathname: string;
  reducedMotion: boolean;
  fellBack: boolean;
  tier: Tier;
};

/** Quyết định nền cho route: chỉ dựng canvas khi không giảm chuyển động, chưa rơi về poster và tier không phải poster. */
export function backdropView(input: BackdropInput): BackdropView {
  const poster = posterUrl(realmForPath(input.pathname).realm);
  const showsPosterOnly = input.reducedMotion || input.fellBack || input.tier === "poster";
  return { canvas: !showsPosterOnly, posterUrl: poster };
}
