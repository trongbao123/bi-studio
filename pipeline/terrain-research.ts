import type { CrewRecorder, CrewJobCtx } from "./crew";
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

export class TerrainResearchError extends Error {
  constructor(readonly routes: string[]) {
    super(`Cần đối chiếu ${routes.length} cảnh 3D: ${routes.join("; ")}`);
  }
}

type ResearchPlan = { shots: Shot[]; places: Map<string, GeoPoint>; log: (message: string) => void };

/** Keep only an uninterrupted stretch of the original itinerary; never bridge an unresolved waypoint. */
function verifiedStretch(route: readonly string[], places: ReadonlyMap<string, GeoPoint>): string[] {
  let longest: string[] = [];
  let stretch: string[] = [];
  for (const name of route) {
    const point = places.get(name);
    if (!point) {
      stretch = [];
      continue;
    }
    stretch.push(name);
    const first = places.get(stretch[0])!;
    if (stretch.length > longest.length && (first.lat !== point.lat || first.lon !== point.lon)) longest = [...stretch];
  }
  return longest;
}

/** Retain the directed 3D treatment and cue boundaries when narrowing a geographic shot. */
export async function repairTerrainShots({ shots, places, log }: ResearchPlan): Promise<Shot[]> {
  const terrain = shots.filter(shot => shot.kind === "terrain");
  const names = new Set(terrain.flatMap(shot => shot.route ?? shot.places ?? []));
  for (const name of names) {
    if (places.has(name)) continue;
    log(`Research đang đối chiếu: ${name}`);
    const point = await researchTerrainPlace(name).catch(() => null);
    if (!point) continue;
    places.set(name, point);
    await dbPlaceStore.write(name, point);
    log(`Đã đối chiếu địa danh ${name}: ${point.lat}, ${point.lon}`);
  }
  const pending: string[] = [];
  const revisedShots = shots.map(shot => {
    if (shot.kind !== "terrain") return shot;
    const route = shot.route ?? shot.places ?? [];
    const points = route.map(name => places.get(name));
    const distinct = new Set(points.map(point => point && `${point.lat},${point.lon}`));
    if (points.every(Boolean) && distinct.size >= 2) return shot;
    const revised = verifiedStretch(route, places);
    if (!revised.length) {
      const issue = `${shot.start.toFixed(1)}s chưa có hai điểm liên tiếp: ${route.join(" → ")}`;
      log(issue);
      pending.push(issue);
      return shot;
    }
    log(`Director sửa cảnh 3D ${shot.start.toFixed(1)}s: ${route.join(" → ")}; đoạn đã xác minh: ${revised.join(" → ")}.`);
    return { ...shot, route: revised, places: revised, title: revised.join(" → ") };
  });
  if (pending.length) throw new TerrainResearchError(pending);
  return revisedShots;
}

type RecordedResearch = ResearchPlan & { recorder: CrewRecorder; ctx: CrewJobCtx };

/** Attach outstanding scenes to the research attempt so the full list is available in the inspector. */
export async function researchStoryboardTerrain({ recorder, ctx, ...plan }: RecordedResearch) {
  const job = await recorder.start("researcher", ctx);
  try {
    const shots = await repairTerrainShots(plan);
    await job.done({ summary: `Đã kiểm tra ${shots.filter(shot => shot.kind === "terrain").length} cảnh địa hình.` });
    return shots;
  } catch (error) {
    await job.fail(error, { routes: error instanceof TerrainResearchError ? error.routes : [] });
    throw error;
  }
}
