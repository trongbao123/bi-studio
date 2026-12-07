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
  const title = name.replace(/\s*\([^)]*\)/g, "").trim();
  if (!title.includes(",") || title.includes("|")) return null;
  const params = new URLSearchParams({ format: "json", action: "query", titles: title, prop: "coordinates", coprimary: "primary" });
  const response = await fetch(`https://vi.wikipedia.org/w/api.php?${params}`, {
    headers: { "User-Agent": WIKI_USER_AGENT }, signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return null;
  const result: GeoResponse = await response.json();
  const page = Object.values(result.query?.pages ?? {}).find(article => article.title.toLocaleLowerCase("vi") === title.toLocaleLowerCase("vi"));
  const point = page?.coordinates?.[0];
  if (!point || point.globe !== "earth" || !Number.isFinite(point.lat) || !Number.isFinite(point.lon)) return null;
  return { lat: point.lat, lon: point.lon };
}

type TerrainLandmark = { label: string; point: GeoPoint; sources: string[] };
const riverMouth: TerrainLandmark = {
  label: "Đầu sông Lục Đầu (ngã ba Nhạn)", point: { lat: 21 + 11 / 60 + 40 / 3600, lon: 106 + 18 / 60 + 41 / 3600 },
  sources: ["Lịch sử Hải Dương, tập I, đoạn ngã ba Nhạn đến Lâu Khê", "05/2014/TT-BTNMT, sông Lục Nam, xã Trí Yên, điểm cuối, F-48-69-D-a"],
};
const gianKhauLandmark: TerrainLandmark = {
  label: "Khu vực Gián Khẩu", point: { lat: 20 + 19 / 60 + 41 / 3600, lon: 105 + 55 / 60 + 58 / 3600 },
  sources: ["06/2019/TT-BTNMT, cầu Gián Khẩu, Gia Trấn, F-48-92-B-d"],
};
const historicalLandmarks = new Map<string, TerrainLandmark>([
  ["Lục Đầu, Hải Dương", riverMouth],
  ["Sông Lục Đầu, Hải Dương", riverMouth],
  ["Lục Đầu Giang, Hải Dương", riverMouth],
  ["Nhật Tảo, Duy Tiên, Hà Nam", {
    label: "Khu vực làng Nhật Tảo (Nhật Tựu)", point: { lat: 20 + 38 / 60 + 13 / 3600, lon: 105 + 53 / 60 + 52 / 3600 },
    sources: ["Thư viện tỉnh Quảng Ngãi, chương VIII, mục đồn Nhật Tảo", "06/2018/TT-BTNMT, thôn Nhật Tựu, Kim Bảng, F-48-80-D-b"],
  }],
  ["Gián Khẩu, Gia Viễn, Ninh Bình", gianKhauLandmark],
  ["Gián Khẩu, Ninh Bình", gianKhauLandmark],
]);

/** Stage individually sourced landmarks without implying a route or the position of a historical battle. */
export function reviseTerrainOverview(shot: Shot, places: Map<string, GeoPoint>, evidence = historicalLandmarks): Shot | undefined {
  const labels = new Set<string>();
  for (const name of shot.route ?? shot.places ?? []) {
    const landmark = evidence.get(name);
    if (!landmark) continue;
    labels.add(landmark.label);
    places.set(landmark.label, landmark.point);
  }
  if (!labels.size) return undefined;
  return { ...shot, terrainOverview: true, route: [...labels], places: [...labels], battles: [], camera: "push", title: "Địa hình khu vực" };
}

type ResearchPlan = { shots: Shot[]; places: Map<string, GeoPoint>; log: (message: string) => void; revise?: (shot: Shot, evidence: Map<string, TerrainLandmark>) => Shot | undefined };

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
export async function repairTerrainShots({ shots, places, log, revise }: ResearchPlan): Promise<Shot[]> {
  const evidence = new Map(historicalLandmarks);
  const terrain = shots.filter(shot => shot.kind === "terrain");
  const unresolved = terrain.filter(shot => !verifiedStretch(shot.route ?? shot.places ?? [], places).length);
  const needEvidence = new Set(revise ? unresolved.flatMap(shot => shot.route ?? shot.places ?? []) : []);
  const names = new Set(terrain.flatMap(shot => shot.route ?? shot.places ?? []));
  for (const name of names) {
    const cached = places.has(name);
    if (cached && (!needEvidence.has(name) || evidence.has(name))) continue;
    log(`Research đang đối chiếu: ${name}`);
    const point = await researchTerrainPlace(name).catch(() => null);
    if (!point) continue;
    if (!evidence.has(name)) evidence.set(name, { label: name, point, sources: [name === "Tam Tầng, Bắc Giang" ? "05/2014/TT-BTNMT" : `https://vi.wikipedia.org/wiki/${encodeURIComponent(name)}`] });
    if (cached) continue;
    places.set(name, point);
    await dbPlaceStore.write(name, point);
    log(`Đã đối chiếu địa danh ${name}: ${point.lat}, ${point.lon}`);
  }
  const revisedShots = shots.map(shot => {
    if (shot.kind !== "terrain") return shot;
    const route = shot.route ?? shot.places ?? [];
    const points = route.map(name => places.get(name));
    const distinct = new Set(points.map(point => point && `${point.lat},${point.lon}`));
    if (points.every(Boolean) && distinct.size >= 2) return shot;
    const revised = verifiedStretch(route, places);
    if (!revised.length) {
      const overview = revise?.(shot, evidence);
      if (overview) return overview;
      // Đường lui: cảnh 3D thiếu điểm không được làm chết cả video — hạ xuống "map", renderer tự lùi tiếp về thẻ chữ nếu <2 địa danh có toạ độ.
      const issue = `${shot.start.toFixed(1)}s chưa có hai điểm liên tiếp: ${route.join(" → ")}`;
      console.warn(`Hạ cảnh 3D xuống bản đồ 2D: ${issue}`);
      log(`Hạ cảnh 3D xuống bản đồ 2D: ${issue}`);
      return { ...shot, kind: "map" as const };
    }
    log(`Director sửa cảnh 3D ${shot.start.toFixed(1)}s: ${route.join(" → ")}; đoạn đã xác minh: ${revised.join(" → ")}.`);
    return { ...shot, route: revised, places: revised, title: revised.join(" → ") };
  });
  return revisedShots;
}

type RecordedResearch = ResearchPlan & { recorder: CrewRecorder; ctx: CrewJobCtx };

/** Attach outstanding scenes to the research attempt so the full list is available in the inspector. */
export async function researchStoryboardTerrain({ recorder, ctx, ...plan }: RecordedResearch) {
  const job = await recorder.start("researcher", ctx);
  const revisions: { start: number; end: number; route: string[]; landmarks: TerrainLandmark[] }[] = [];
  try {
    const shots = await repairTerrainShots({ ...plan, revise: (shot, evidence) => {
      const overview = reviseTerrainOverview(shot, plan.places, evidence);
      if (overview) {
        const route = shot.route ?? shot.places ?? [];
        const landmarks = route.flatMap(name => evidence.get(name) ?? []);
        revisions.push({ start: shot.start, end: shot.end, route, landmarks });
        plan.log(`Director sửa cảnh ${shot.start.toFixed(1)}s: toàn cảnh địa hình · ${overview.route?.join(", ")}`);
      }
      return overview;
    } });
    await job.done({ output: { revisions }, summary: `Đã kiểm tra ${shots.filter(shot => shot.kind === "terrain").length} cảnh địa hình.` });
    return shots;
  } catch (error) {
    await job.fail(error, { revisions });
    throw error;
  }
}
