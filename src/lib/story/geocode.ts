// Toạ độ địa danh cho cảnh bản đồ: hỏi OpenStreetMap Nominatim một lần rồi nhớ trong bảng `places`
// (Nominatim cho tối đa 1 lượt/giây — tra lại mỗi lần render là vi phạm và chậm).
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { places } from "@/db/schema";
import { realSleep, type Sleep } from "./wiki-api";

export type GeoPoint = { lat: number; lon: number };
/** Kho toạ độ đã tra (bảng `places`); test thay bằng bản trong bộ nhớ. */
export type PlaceStore = {
  read(query: string): Promise<{ found: boolean; point: GeoPoint | null }>;
  write(query: string, point: GeoPoint | null): Promise<void>;
};

/** Nominatim yêu cầu tối đa 1 lượt/giây — chờ hơn 1 giây cho chắc. */
export const NOMINATIM_GAP_MS = 1100;
const USER_AGENT = "ma-ton-studio/1.0 (history research bot)";

/** Kho mặc định: bảng `places`; lat NULL = đã tra và không tìm thấy (khỏi hỏi lại). */
export const dbPlaceStore: PlaceStore = {
  async read(query) {
    const [row] = await db().select().from(places).where(eq(places.query, query));
    if (!row) return { found: false, point: null };
    return { found: true, point: row.lat == null || row.lon == null ? null : { lat: row.lat, lon: row.lon } };
  },
  async write(query, point) {
    await db()
      .insert(places)
      .values({ query, lat: point?.lat ?? null, lon: point?.lon ?? null })
      .onConflictDoUpdate({ target: places.query, set: { lat: point?.lat ?? null, lon: point?.lon ?? null, updatedAt: new Date() } });
  },
};

/**
 * Kết quả tra một địa danh: `transient` = true khi lỗi mạng/HTTP/timeout NGAY LÚC NÀY — KHÁC hẳn Nominatim
 * tra xong và kết luận thật "không có địa danh này" (`point: null, transient: false`). Phân biệt này cần đẩy
 * lên tới `pickSceneRenderer` (C1 review round 2): lùi cấp bản đồ → thẻ chữ vì lỗi mạng tạm thời không được
 * cất vào `scene.json` như lùi cấp ĐÚNG nghiệp vụ (địa danh thật sự không tra được), nếu không cảnh sẽ đóng
 * băng mãi ở thẻ chữ dù Nominatim phục hồi (đúng lớp lỗi với video #10000 — xem C1 vòng 1, `history-scene.ts`).
 */
export type GeoLookup = { point: GeoPoint | null; transient: boolean };

async function lookupGeoPoint(query: string, store: PlaceStore): Promise<GeoLookup> {
  const known = await store.read(query);
  if (known.found) return { point: known.point, transient: false };
  const params = new URLSearchParams({ q: query, format: "json", limit: "1" });
  const point = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(10000) })
    .then(async (res) => {
      if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
      const [first] = (await res.json()) as { lat: string; lon: string }[];
      return first ? { lat: Number(first.lat), lon: Number(first.lon) } : null;
    })
    .catch((e: unknown) => {
      console.warn(`⚠ Tra toạ độ "${query}" lỗi:`, e instanceof Error ? e.message : e);
      return undefined;
    });
  if (point === undefined) return { point: null, transient: true };
  await store.write(query, point);
  return { point, transient: false };
}

/** Toạ độ của một địa danh; chưa tra bao giờ thì hỏi Nominatim rồi nhớ lại. Không tìm thấy / lỗi mạng → null
 * (tương thích API cũ — không phân biệt được lỗi tạm thời, dùng `geocodeAll` khi cần phân biệt). */
export async function geocodePlace(query: string, store: PlaceStore = dbPlaceStore): Promise<GeoPoint | null> {
  return (await lookupGeoPoint(query, store)).point;
}

/** Toạ độ đã tra được + các địa danh lỗi TẠM THỜI (mạng/HTTP/timeout) của lượt tra này — khác các địa danh
 * đơn giản không có trong `found` vì Nominatim đã tra xong và kết luận thật không tồn tại. */
export type GeocodeAllResult = { found: Map<string, GeoPoint>; transientFailures: Set<string> };

/** Toạ độ của nhiều địa danh (bỏ qua chỗ không tra được), chờ giữa các lượt gọi mạng. */
export async function geocodeAll(queries: string[], store: PlaceStore = dbPlaceStore, sleep: Sleep = realSleep): Promise<GeocodeAllResult> {
  const found = new Map<string, GeoPoint>();
  const transientFailures = new Set<string>();
  const unique = [...new Set(queries)];
  for (const [i, query] of unique.entries()) {
    if (i > 0) await sleep(NOMINATIM_GAP_MS);
    const { point, transient } = await lookupGeoPoint(query, store);
    if (point) found.set(query, point);
    else if (transient) transientFailures.add(query);
  }
  return { found, transientFailures };
}

/** Điểm nằm trong khung bản đồ. */
export const inBounds = (p: GeoPoint, box: { w: number; e: number; s: number; n: number }) =>
  p.lon >= box.w && p.lon <= box.e && p.lat >= box.s && p.lat <= box.n;
