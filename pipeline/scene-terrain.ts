// Cảnh địa hình 3D: mặt đất theo độ cao thật, mũi tên hành quân 3D, máy quay bay. Hai engine:
//   three  — three.js trong Chromium headless (SwiftShader) ngay trên runner, mặc định (pipeline/three-render.ts);
//   kaggle — Blender trên Kaggle GPU (kaggleTerrainJob), còn giữ làm đường lùi/đường chính khi TERRAIN_ENGINE=kaggle.
// Hết giờ / lỗi / quá ngân sách thì trả false để bên gọi lùi cảnh đó (engine kế tiếp, rồi bản đồ 2D — video vẫn đủ độ dài).
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";
import type { TerrainConfig } from "@/lib/scene3d/terrain/config";
import type { GeoPoint } from "@/lib/story/geocode";
import type { Shot } from "@/lib/story/storyboard";
import { boxFor, loadShapes, pathData, projector } from "./geo-base";
import { createDataset, deleteDataset, downloadTo, kaggleAuth, kernelOutput, kernelState, pushKernel, recordGpuUsage } from "./kaggle";

/** Mỗi video chỉ 2–4 cảnh đắt giá được render 3D (Kaggle ~30 giờ GPU/tuần, dùng chung với việc khác). */
export const TERRAIN_MAX_SECONDS_PER_VIDEO = 240;
/** three.js chạy trên CPU runner (0 phút GPU) nên ngân sách giây rộng hơn, nhưng bị chặn thêm bởi trần thời gian dựng. */
export const TERRAIN_THREE_MAX_SECONDS_PER_VIDEO = 600;
const MS_PER_MINUTE_BUILD = 60_000;
const THREE_BUILD_CAP_MINUTES = 45;
export const TERRAIN_THREE_BUILD_CAP_MS = THREE_BUILD_CAP_MINUTES * MS_PER_MINUTE_BUILD;
export const TERRAIN_FPS = 25;
/** Texture bản đồ đắp lên mặt địa hình. */
const TEXTURE_W = 4096;
const ASPECT = 16 / 9;

export type TerrainEngine = "three" | "kaggle";

/**
 * Chuỗi engine thử lần lượt cho mỗi cảnh. `TERRAIN_ENGINE`: three (mặc định) | kaggle | off.
 * three lỗi thì chỉ lùi sang Kaggle khi bật `TERRAIN_KAGGLE_FALLBACK=1` (tốn giờ GPU); không thì lùi thẳng về bản đồ 2D.
 */
export function terrainEngines(env: Record<string, string | undefined> = process.env): TerrainEngine[] {
  const engine = (env.TERRAIN_ENGINE ?? "three").trim().toLowerCase();
  if (engine === "off") return [];
  if (engine === "kaggle") return ["kaggle"];
  return env.TERRAIN_KAGGLE_FALLBACK === "1" ? ["three", "kaggle"] : ["three"];
}

/** Ngân sách giây 3D cho một video. */
type TerrainPlan = { shots: readonly Shot[]; places: ReadonlyMap<string, GeoPoint>; engines: readonly TerrainEngine[] };

/** Check the directed terrain sequence before spending render time on other scenes. */
export function validateTerrainPlan({ shots, places, engines }: TerrainPlan): void {
  const terrain = shots.filter(shot => shot.kind === "terrain");
  if (!terrain.length) return;
  if (!engines.length) throw new Error("Storyboard cần cảnh địa hình 3D nhưng engine địa hình đang tắt.");
  const seconds = terrain.reduce((total, shot) => total + Math.max(1, shot.end - shot.start), 0);
  const budget = engines.reduce((total, engine) => total + (engine === "three" ? TERRAIN_THREE_MAX_SECONDS_PER_VIDEO : TERRAIN_MAX_SECONDS_PER_VIDEO), 0);
  if (seconds > budget) throw new Error(`Storyboard cần ${Math.ceil(seconds)} giây địa hình 3D, vượt ngân sách ${budget} giây. Director cần chọn lại các chặng trọng tâm.`);
  for (const shot of terrain) {
    const names = shot.route ?? shot.places ?? [];
    const points = names.map(name => places.get(name)).filter((point): point is GeoPoint => point !== undefined);
    if (points.length !== names.length || new Set(points.map(point => `${point.lat},${point.lon}`)).size < (shot.terrainOverview ? 1 : 2)) {
      throw new Error(`Director cần xác minh tọa độ tuyến 3D ở giây ${shot.start.toFixed(1)}: ${names.join(" → ")}.`);
    }
  }
}

export type TerrainBudget = { take(seconds: number): boolean; finish(): void; used(): number; limit: number };

/** Trần thời gian dựng (ms, mặc định không giới hạn) và đồng hồ (để test). */
export type TerrainBudgetClock = { wallMs?: number; now?: () => number };

/** Concurrent terrain renders share one build clock. Time spent exclusively on other scene types is excluded. */
export function terrainBudget(limit = TERRAIN_MAX_SECONDS_PER_VIDEO, { wallMs = Infinity, now = Date.now }: TerrainBudgetClock = {}): TerrainBudget {
  let spent = 0;
  let activeRenders = 0;
  let activeSince = 0;
  let completedBuildMs = 0;
  return {
    take(seconds) {
      const current = now();
      const activeMs = activeRenders ? current - activeSince : 0;
      if (completedBuildMs + activeMs > wallMs || spent + seconds > limit) return false;
      if (!activeRenders) activeSince = current;
      activeRenders++;
      spent += seconds;
      return true;
    },
    finish() {
      activeRenders--;
      if (!activeRenders) completedBuildMs += now() - activeSince;
    },
    used: () => spent,
    limit,
  };
}

/** Ngân sách của engine three: 600 giây cảnh + trần 45 phút dựng cho cả video. */
export const threeTerrainBudget = () => terrainBudget(TERRAIN_THREE_MAX_SECONDS_PER_VIDEO, { wallMs: TERRAIN_THREE_BUILD_CAP_MS });

/** Việc gửi sang Kaggle: đẩy dataset + chạy kernel Blender + tải khung hình về `framesDir`. */
export type KaggleTerrainJob = (o: { dir: string; framesDir: string; shot: Shot }) => Promise<void>;

/** Việc dựng bằng three.js: ghi thẳng mp4 vào `out`. */
export type ThreeTerrainJob = (o: { dir: string; out: string; shot: Shot }) => Promise<void>;

/**
 * Cầu dao (riêng mỗi engine): hỏng hoặc hết giờ MỘT lần là tắt engine đó cho cả video, lượt sau ném lỗi ngay.
 * Không có cầu dao thì mỗi cảnh terrain lại chờ lại từ đầu — hàng chục cảnh × 20 phút, job hết giờ trước khi dựng xong.
 */
export function stopAfterFailure<A>(job: (arg: A) => Promise<void>, onStop?: (reason: string) => void, label = "Kaggle"): (arg: A) => Promise<void> {
  let stopped = "";
  return async (o) => {
    if (stopped) throw new Error(`Đã tắt cảnh 3D cho video này sau lần ${label} hỏng đầu tiên (${stopped})`);
    try {
      await job(o);
    } catch (e) {
      stopped = e instanceof Error ? e.message : String(e);
      onStop?.(stopped);
      throw e;
    }
  };
}

export type TerrainRun = {
  shot: Shot;
  places: Map<string, GeoPoint>;
  dir: string;
  out: string;
  budget: TerrainBudget;
} & ({ engine?: "kaggle"; runOnKaggle: KaggleTerrainJob } | { engine: "three"; renderThree: ThreeTerrainJob });

/** Texture bản đồ (đất, sông, biển) để đắp lên mặt địa hình. */
export async function writeTexture(points: GeoPoint[], dir: string) {
  const box = boxFor(points, ASPECT);
  const height = Math.round((TEXTURE_W * (box.n - box.s)) / ((box.e - box.w) * Math.cos((((box.s + box.n) / 2) * Math.PI) / 180)));
  const project = projector(box, TEXTURE_W, height);
  const shapes = await loadShapes(box);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${TEXTURE_W}" height="${height}">
<rect width="${TEXTURE_W}" height="${height}" fill="#1c3a4d"/>
<g fill="#cdb47c">${shapes.land.map((r) => `<path d="${pathData(r, project, true)}"/>`).join("")}</g>
<g fill="none" stroke="#2c6f9c" stroke-width="16" stroke-linecap="round">${shapes.rivers.map((r) => `<path d="${pathData(r, project, false)}"/>`).join("")}</g>
<g fill="none" stroke="#6b5530" stroke-width="5">${shapes.coast.map((r) => `<path d="${pathData(r, project, false)}"/>`).join("")}</g>
</svg>`;
  await writeFile(path.join(dir, "texture.png"), new Resvg(svg).render().asPng());
  return { box, textureHeight: height };
}

/**
 * Dựng một cảnh địa hình 3D bằng đúng một engine. Trả `true` khi ra được file; `false` khi không làm được (hết ngân sách,
 * thiếu toạ độ, engine lỗi/hết giờ) — bên gọi thử engine kế tiếp hoặc lùi về bản đồ 2D.
 */
export async function renderTerrainScene(run: TerrainRun): Promise<boolean> {
  const { shot, places, dir, out, budget } = run;
  const engine: TerrainEngine = run.engine ?? "kaggle";
  const names = shot.route ?? shot.places ?? [];
  const points = names.map((n) => places.get(n)).filter((p): p is GeoPoint => p != null);
  if (points.length < (shot.terrainOverview ? 1 : 2)) {
    console.warn(`⚠ Cảnh 3D thiếu toạ độ (${names.join(", ")}) — lùi về bản đồ 2D`);
    return false;
  }
  const seconds = Math.max(1, shot.end - shot.start);
  if (!budget.take(seconds)) {
    console.log(`• Hết ngân sách cảnh 3D ${engine} (${budget.used()}/${budget.limit} giây hoặc quá trần thời gian dựng) — cảnh này không dùng ${engine}`);
    return false;
  }
  try {
    await mkdir(dir, { recursive: true });
    const { box, textureHeight } = await writeTexture(points, dir);
    const route = names.flatMap((name) => {
      const point = places.get(name);
      return point ? [{ name: name.split(",")[0].trim(), lat: point.lat, lon: point.lon, battle: (shot.battles ?? []).includes(name) }] : [];
    });
    const config: TerrainConfig = { overview: shot.terrainOverview, bbox: box, textureW: TEXTURE_W, textureH: textureHeight, route, seconds, fps: TERRAIN_FPS, camera: shot.camera, title: shot.title ?? "" };
    await writeFile(path.join(dir, "config.json"), JSON.stringify(config, null, 1));
    if (run.engine === "three") {
      await run.renderThree({ dir, out, shot });
      return true;
    }
    const framesDir = path.join(dir, "frames");
    await mkdir(framesDir, { recursive: true });
    await run.runOnKaggle({ dir, framesDir, shot });
    const { ffmpeg } = await import("./ffmpeg");
    await ffmpeg(["-framerate", String(TERRAIN_FPS), "-i", path.join(framesDir, "f%05d.png"), "-vf", "format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", out]);
    return true;
  } catch (e) {
    console.warn(`⚠ Cảnh 3D (${engine}) lỗi — lùi:`, e instanceof Error ? e.message : e);
    return false;
  } finally {
    budget.finish();
  }
}

/** Việc dựng three.js thật: Chromium headless + SwiftShader; thiếu Chrome/WebGL/ô độ cao thì ném lỗi rõ (cầu dao tắt engine). */
export type ThreeTerrainJobInput = { log: (text: string) => void; tileDir?: string };

/** Việc dựng three.js thật cho một cảnh: gọi `renderTerrainThree`, log ms/khung từng pha. */
export function threeTerrainJob({ log, tileDir = path.resolve(".render", "terrarium-tiles") }: ThreeTerrainJobInput): ThreeTerrainJob {
  return async ({ dir, out }) => {
    const { renderTerrainThree } = await import("./three-render");
    const result = await renderTerrainThree({ dir, out, log, tileDir });
    const ms = (phase: keyof typeof result.phases) => `${result.phases[phase].p50.toFixed(0)}/${result.phases[phase].p95.toFixed(0)}`;
    log(`Cảnh 3D (three) xong: ${result.frames} khung ${(result.totalMs / MS_PER_SECOND).toFixed(0)}s; ms/khung p50/p95 — vẽ ${ms("render")}, mã hoá ${ms("encode")}, chuyển ${ms("transfer")}, ffmpeg ${ms("ffmpeg")}`);
  };
}

/**
 * Chờ kernel Blender tối đa ngần này phút (cài Blender ~2 phút + render). Để 55 phút thì một video 527 cảnh
 * chờ Kaggle lâu hơn cả hạn 355 phút của job — thà lùi sớm về bản đồ 2D còn hơn chết giờ.
 */
const KAGGLE_MAX_WAIT_MINUTES = 20;
const POLL_MS = 20_000;
const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60_000;
const SECONDS_PER_MINUTE = 60;

/** Việc gửi Kaggle thật: đẩy dataset (config + texture + font + script), chạy kernel, tải khung hình về. */
export function kaggleTerrainJob({ videoId, log }: { videoId: number; log: (text: string) => void }): KaggleTerrainJob {
  return async ({ dir, framesDir }) => {
    const auth = kaggleAuth();
    if (!auth) throw new Error("Chưa cấu hình Kaggle (KAGGLE_USERNAME / KAGGLE_API_TOKEN) — không render được cảnh 3D");
    const stamp = Date.now().toString(36);
    const dataset = `mts-terr-data-${videoId}-${stamp}`;
    const slug = `mts-terr-run-${videoId}-${stamp}`;
    await createDataset(auth, {
      slug: dataset,
      title: dataset,
      files: [
        { name: "config.json", path: path.join(dir, "config.json") },
        { name: "texture.png", path: path.join(dir, "texture.png") },
        { name: "scene.py", path: path.resolve("kaggle/terrain/scene.py") },
        { name: "BeVietnamPro-Bold.ttf", path: path.resolve("pipeline/fonts/BeVietnamPro-Bold.ttf") },
      ],
    });
    const url = await pushKernel(auth, { slug, title: slug, datasetSlug: dataset, scriptPath: path.resolve("kaggle/terrain/run.py") });
    log(`Cảnh 3D giao Kaggle — ${url}`);
    const startedAt = Date.now();
    const deadline = startedAt + KAGGLE_MAX_WAIT_MINUTES * MS_PER_MINUTE;
    let phase = "queued";
    while (Date.now() < deadline) {
      phase = (await kernelState(auth, slug).catch(() => ({ phase: "queued" as const }))).phase;
      if (phase === "done" || phase === "failed") break;
      await new Promise((r) => setTimeout(r, POLL_MS));
    }
    try {
      if (phase !== "done") throw new Error(`Kernel 3D ${phase === "failed" ? "lỗi" : `quá ${KAGGLE_MAX_WAIT_MINUTES} phút`}`);
      const out = await kernelOutput(auth, slug);
      const frames = out.files.filter((f) => /\.png$/.test(f.fileName));
      if (!frames.length) throw new Error(`Kernel 3D không trả khung hình nào: ${out.log.slice(-400)}`);
      for (const f of frames) await downloadTo(f.url, path.join(framesDir, path.basename(f.fileName)));
      void recordGpuUsage(Math.round((Date.now() - startedAt) / 1000 / SECONDS_PER_MINUTE) * SECONDS_PER_MINUTE);
      log(`Cảnh 3D xong: ${frames.length} khung`);
    } finally {
      void deleteDataset(auth, dataset);
    }
  };
}
