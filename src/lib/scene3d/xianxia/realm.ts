/** Mã cõi cảnh tu tiên dùng làm phông nền Studio và khung phim. */
export type RealmId =
  | "tien-canh"
  | "day-bien"
  | "thu-cac"
  | "bien-may"
  | "tran-phap"
  | "dung-nham";

/** Cõi được chọn cho một route; `still` = đứng yên (không hoạt họa) để không phân tâm. */
export type RealmChoice = { realm: RealmId; still: boolean };

type RouteRule = {
  prefix: string;
  realm: RealmId;
  /** Trang con của tiền tố (vd `/videos/42`) dựng cảnh tĩnh. */
  stillOnSubpath?: boolean;
};

const ROUTE_RULES: readonly RouteRule[] = [
  { prefix: "/", realm: "tien-canh" },
  { prefix: "/login", realm: "tien-canh" },
  { prefix: "/about", realm: "tien-canh" },
  { prefix: "/privacy", realm: "tien-canh" },
  { prefix: "/videos", realm: "day-bien", stillOnSubpath: true },
  { prefix: "/series", realm: "thu-cac" },
  { prefix: "/chapters", realm: "thu-cac" },
  { prefix: "/lich-su", realm: "thu-cac" },
  { prefix: "/studio/analytics", realm: "bien-may" },
  { prefix: "/studio", realm: "tran-phap" },
  { prefix: "/settings", realm: "tran-phap" },
  { prefix: "/usage", realm: "tran-phap" },
  { prefix: "/trends", realm: "tran-phap" },
];

const FALLBACK_REALM: RealmId = "tran-phap";

/** Cõi đã đăng ký trong sổ cõi: chụp và xuất phim được dù chưa bật trên web. */
export const FILM_READY_REALMS: ReadonlySet<RealmId> = new Set<RealmId>(["tien-canh", "day-bien", "thu-cac", "bien-may", "tran-phap", "dung-nham"]);

/** Cõi đã bật trên web (có poster); luôn là tập con của `FILM_READY_REALMS`. */
export const IMPLEMENTED_REALMS: ReadonlySet<RealmId> = new Set<RealmId>(["tien-canh", "day-bien", "thu-cac", "bien-may", "tran-phap", "dung-nham"]);

function stripTrailingSlash(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith("/")) return pathname.slice(0, -1);
  return pathname;
}

function matchesPrefix(path: string, prefix: string): boolean {
  if (prefix === "/") return path === "/";
  return path === prefix || path.startsWith(`${prefix}/`);
}

/**
 * Chọn cõi cho một đường dẫn bằng cách khớp tiền tố dài nhất theo ranh giới đoạn.
 *
 * @remarks Route lạ rơi về `tran-phap`; dấu `/` cuối bị bỏ trước khi khớp.
 */
export function realmForPath(pathname: string): RealmChoice {
  const path = stripTrailingSlash(pathname);
  let bestRule: RouteRule | null = null;
  for (const rule of ROUTE_RULES) {
    const isLongerMatch = !bestRule || rule.prefix.length > bestRule.prefix.length;
    if (isLongerMatch && matchesPrefix(path, rule.prefix)) bestRule = rule;
  }
  if (!bestRule) return { realm: FALLBACK_REALM, still: false };
  const isSubpath = path !== bestRule.prefix;
  return { realm: bestRule.realm, still: Boolean(bestRule.stillOnSubpath) && isSubpath };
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
