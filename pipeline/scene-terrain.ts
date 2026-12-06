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
import { createDataset, deleteDataset, downloadTo, gpuQueueAvailable, kaggleAuth, kernelOutput, pushKernel, recordGpuUsage, waitKernel, type WaitKernelResult } from "./kaggle";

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
  for (const shot of terrain) {
    const names = shot.route ?? shot.places ?? [];
    const points = names.map(name => places.get(name)).filter((point): point is GeoPoint => point !== undefined);
    if (points.length !== names.length || new Set(points.map(point => `${point.lat},${point.lon}`)).size < (shot.terrainOverview ? 1 : 2)) {
      throw new Error(`Director cần xác minh tọa độ tuyến 3D ở giây ${shot.start.toFixed(1)}: ${names.join(" → ")}.`);
    }
  }
}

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
 * Dựng một cảnh địa hình 3D bằng đúng một engine. Trả `true` khi ra được file; `false` khi không làm được (thiếu toạ độ, engine lỗi/hết giờ) — bên gọi thử engine kế tiếp hoặc lùi về bản đồ 2D.
 */
export async function renderTerrainScene(run: TerrainRun): Promise<boolean> {
  const { shot, places, dir, out } = run;
  const engine: TerrainEngine = run.engine ?? "kaggle";
  const names = shot.route ?? shot.places ?? [];
  const points = names.map((n) => places.get(n)).filter((p): p is GeoPoint => p != null);
  if (points.length < (shot.terrainOverview ? 1 : 2)) {
    console.warn(`⚠ Cảnh 3D thiếu toạ độ (${names.join(", ")}) — lùi về bản đồ 2D`);
    return false;
  }
  const seconds = Math.max(1, shot.end - shot.start);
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
const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60_000;
const SECONDS_PER_MINUTE = 60;

/** Lý do dừng kernel 3D theo `phase` trả về từ `waitKernel` — AC-1: hàng chờ GPU quá hạn tách riêng khỏi hạn tổng. */
function terrainStopReason(waited: WaitKernelResult): string {
  if (waited.phase === "failed") return "lỗi";
  if (waited.phase === "queue-timeout") return `hàng chờ GPU quá ${waited.queueMinutes} phút — Kaggle chưa cấp GPU`;
  return `quá ${KAGGLE_MAX_WAIT_MINUTES} phút`;
}

/** Việc gửi Kaggle thật: đẩy dataset (config + texture + font + script), chạy kernel, tải khung hình về. */
export function kaggleTerrainJob({ videoId, log }: { videoId: number; log: (text: string) => void }): KaggleTerrainJob {
  return async ({ dir, framesDir }) => {
    const auth = kaggleAuth();
    if (!auth) throw new Error("Chưa cấu hình Kaggle (KAGGLE_USERNAME / KAGGLE_API_TOKEN) — không render được cảnh 3D");
    if (!gpuQueueAvailable()) throw new Error("Kaggle GPU đã tắt cho job này (hàng chờ GPU quá hạn trước đó) — dùng đường dự phòng");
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
    const url = await pushKernel(auth, { slug, title: slug, datasetSlug: dataset, scriptPath: path.resolve("kaggle/terrain/run.py") }).catch(async (e) => {
      await deleteDataset(auth, dataset);
      throw e;
    });
    log(`Cảnh 3D giao Kaggle — ${url}`);
    const startedAt = Date.now();
    const waited = await waitKernel(auth, slug, { deadline: startedAt + KAGGLE_MAX_WAIT_MINUTES * MS_PER_MINUTE });
    try {
      if (waited.phase !== "done") throw new Error(`Kernel 3D ${terrainStopReason(waited)}`);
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
