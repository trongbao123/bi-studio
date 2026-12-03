import { dbPlaceStore, type GeoPoint } from "@/lib/story/geocode";
import type { Shot } from "@/lib/story/storyboard";
import { WIKI_USER_AGENT } from "@/lib/story/wiki-api";

type GeoPage = { title: string; coordinates?: { lat: number; lon: number; globe?: string }[] };
type GeoResponse = { query?: { pages?: Record<string, GeoPage> } };

/** Match the complete qualified article title; a regional capital is not a substitute for a missing village. */
export async function researchTerrainPlace(name: string): Promise<GeoPoint | null> {
  if (name === "Tam Tầng, Bắc Giang") {
    // TT 05/2014/TT-BTNMT, Việt Yên: thôn Tam Tầng, xã Quang Châu, 21°13′21″N 106°05′47″E.
    return { lat: 21.2225, lon: 106.096388888889 };
  }
  if (!name.includes(",") || name.includes("|")) return null;
  const params = new URLSearchParams({ format: "json", action: "query", titles: name, prop: "coordinates", coprimary: "primary" });
  const response = await fetch(`https://vi.wikipedia.org/w/api.php?${params}`, {
    headers: { "User-Agent": WIKI_USER_AGENT }, signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return null;
  const result: GeoResponse = await response.json();
  const page = Object.values(result.query?.pages ?? {}).find(article => article.title.toLocaleLowerCase("vi") === name.toLocaleLowerCase("vi"));
  const point = page?.coordinates?.[0];
  if (!point || point.globe !== "earth" || !Number.isFinite(point.lat) || !Number.isFinite(point.lon)) return null;
  return { lat: point.lat, lon: point.lon };
}

type ResearchPlan = { shots: Shot[]; places: Map<string, GeoPoint>; log: (message: string) => void };

/** Preserve cue timing and narration when an unverified route requires a different visual. */
export async function repairTerrainShots({ shots, places, log }: ResearchPlan): Promise<Shot[]> {
  const terrain = shots.filter(shot => shot.kind === "terrain");
  const names = new Set(terrain.flatMap(shot => shot.route ?? shot.places ?? []));
  for (const name of names) {
    if (places.has(name)) continue;
    const point = await researchTerrainPlace(name).catch(() => null);
    if (!point) continue;
    places.set(name, point);
    await dbPlaceStore.write(name, point);
    log(`Đã đối chiếu địa danh ${name}: ${point.lat}, ${point.lon}`);
  }
  return shots.map(shot => {
    if (shot.kind !== "terrain") return shot;
    const route = shot.route ?? shot.places ?? [];
    const points = route.map(name => places.get(name));
    const distinct = new Set(points.map(point => point && `${point.lat},${point.lon}`));
    if (points.every(Boolean) && distinct.size >= 2) return shot;
    log(`Director sửa cảnh ${shot.start.toFixed(1)}s: tuyến chưa đủ căn cứ (${route.join(" → ")}), dùng tranh minh họa theo lời kể.`);
    return { ...shot, kind: "art", route: undefined, battles: undefined, artPrompt: shot.narration || shot.title || shot.artPrompt };
  });
}
