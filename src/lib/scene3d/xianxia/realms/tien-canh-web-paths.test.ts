import { describe, expect, it } from "vitest";
import type { RealmId } from "@/lib/scene3d/xianxia/realm";
import { createTienCanhRealm } from "@/lib/scene3d/xianxia/realms/tien-canh";
import { TIEN_CANH_DRAGON_PATH, TIEN_CANH_PHOENIX_PATH } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";

const SEED = 5;

/** Các trạm mà route web dùng (dung-nham không có route). */
const WEB_STATIONS: readonly RealmId[] = ["tien-canh", "day-bien", "thu-cac", "bien-may", "tran-phap"];

describe("bố cục phim giữ nguyên đường bay điện ảnh", () => {
  it.each(WEB_STATIONS)("trạm %s: film trả đường gốc (chỉ lệch seed theo cõi)", (station) => {
    const { dragon, phoenix } = createTienCanhRealm({ seed: SEED }).actorPathsFor(station, "film");
    expect(dragon).toEqual({ ...TIEN_CANH_DRAGON_PATH, seed: TIEN_CANH_DRAGON_PATH.seed + SEED });
    expect(phoenix).toEqual({ ...TIEN_CANH_PHOENIX_PATH, seed: TIEN_CANH_PHOENIX_PATH.seed + SEED });
  });
});
