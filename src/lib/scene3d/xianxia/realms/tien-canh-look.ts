import { GRADE } from "@/lib/scene3d/xianxia/grade";
import { BLOOM_SETTINGS } from "@/lib/scene3d/xianxia/post-fx";
import { CLOUD_PALETTE, freezeLook, type RealmLook } from "@/lib/scene3d/xianxia/realms/realm-look";
import { MOON_DIRECTION } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";

/** Look Tiên cảnh (hằng đóng băng): đúng giá trị đang chạy (grade, bloom toàn cục) và màu mây hiện có. */
export const TIEN_CANH_LOOK: RealmLook = freezeLook({
  veil: CLOUD_PALETTE.body,
  veilRim: CLOUD_PALETTE.rim,
  keyLight: [...MOON_DIRECTION],
  exposure: 1,
  grade: { shadowTint: GRADE.shadowTint, highlightTint: GRADE.highlightTint, contrast: GRADE.contrast, saturation: GRADE.saturation, vignette: GRADE.vignette },
  bloomStrength: BLOOM_SETTINGS.strength,
  haze: 0,
  cast: { dragon: true, phoenix: true },
});
