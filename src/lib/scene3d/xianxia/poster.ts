import { resolveImplementedRealm, type RealmId } from "./realm";

/** Kích thước ảnh poster mỗi cõi (px). */
export const POSTER_SIZE = { width: 1600, height: 900 } as const;

/** Giây chụp poster của từng cõi (mặc định 6; vòng chỉnh hình của cõi nào đổi giá trị của cõi đó). */
export const POSTER_SHOT_SEC: Readonly<Record<RealmId, number>> = {
  "tien-canh": 6,
  "day-bien": 6,
  "thu-cac": 6,
  "bien-may": 6,
  "tran-phap": 6,
  "dung-nham": 6,
};

/** Trần dung lượng một poster webp (byte). */
export const POSTER_MAX_BYTES = 150_000;

/** Các mức chất lượng webp thử lần lượt từ cao xuống cho tới khi vừa trần dung lượng. */
export const POSTER_QUALITY_STEPS: readonly number[] = [78, 70, 62, 55];

/** Đường dẫn poster của cõi; cõi chưa dựng dùng poster Tiên cảnh để không 404. */
export function posterUrl(realm: RealmId): string {
  return `/realms/${resolveImplementedRealm(realm)}.webp`;
}
