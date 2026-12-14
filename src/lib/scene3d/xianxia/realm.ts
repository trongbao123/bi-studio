/** Mã cõi cảnh tu tiên dùng làm phông nền Studio và khung phim. */
export type RealmId =
  | "tien-canh"
  | "day-bien"
  | "thu-cac"
  | "bien-may"
  | "tran-phap"
  | "dung-nham";

/** Cõi được chọn cho một route; `still` = đứng yên (không hoạt họa). */
export type RealmChoice = { realm: RealmId; still: boolean };

/** Route công khai có nền 3D; mọi route khác là trang làm việc, nền phẳng. */
const BACKDROP_ROUTES: readonly string[] = ["/", "/login", "/about", "/privacy"];

/** Cõi nền của các route công khai. */
const BACKDROP_REALM: RealmId = "tien-canh"; // clean-scan-allow: RealmId là union dùng chung với phim, không có enum

/** Cõi đã đăng ký trong sổ cõi: chụp và xuất phim được dù chưa bật trên web. */
export const FILM_READY_REALMS: ReadonlySet<RealmId> = new Set<RealmId>(["tien-canh", "day-bien", "thu-cac", "bien-may", "tran-phap", "dung-nham"]);

/** Cõi đã bật trên web (có poster); luôn là tập con của `FILM_READY_REALMS`. */
export const IMPLEMENTED_REALMS: ReadonlySet<RealmId> = new Set<RealmId>(["tien-canh", "day-bien", "thu-cac", "bien-may", "tran-phap", "dung-nham"]);

function stripTrailingSlash(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith("/")) return pathname.slice(0, -1);
  return pathname;
}

/**
 * Chọn cõi nền cho một đường dẫn; `null` = trang làm việc, không dựng nền.
 *
 * @remarks Dấu `/` cuối bị bỏ trước khi khớp; route lạ coi là trang làm việc.
 */
export function realmForPath(pathname: string): RealmChoice | null {
  const path = stripTrailingSlash(pathname);
  if (!BACKDROP_ROUTES.includes(path)) return null;

  return { realm: BACKDROP_REALM, still: false };
}

/** Đổi cõi chưa dựng sang `tien-canh` để luôn có cảnh hiển thị được. */
export function resolveImplementedRealm(realmId: RealmId): RealmId {
  return IMPLEMENTED_REALMS.has(realmId) ? realmId : "tien-canh";
}

/** Cõi quay phim được giữ nguyên; cõi chưa đăng ký trong `FILM_READY_REALMS` ném lỗi (không rơi về Tiên cảnh để ảnh/clip không bị nhầm). */
export function requireFilmReadyRealm(realmId: RealmId): RealmId {
  if (!FILM_READY_REALMS.has(realmId)) throw new Error(`Cõi "${realmId}" chưa quay phim được (cõi quay phim được: ${[...FILM_READY_REALMS].join(", ")})`);
  return realmId;
}

export type FilmWorldRequest = { realmId: RealmId; choice: RealmChoice };

/**
 * Yêu cầu dựng thế giới cho phim: cõi theo `scene` (phải quay phim được), `station` chỉ chọn trạm camera trong cõi đó
 * (mặc định trạm chính của cõi).
 */
export function resolveFilmWorldRequest(scene: RealmId, station?: RealmId): FilmWorldRequest {
  const realmId = requireFilmReadyRealm(scene);
  return { realmId, choice: { realm: station ?? realmId, still: false } };
}
