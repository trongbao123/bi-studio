// Dựng cảnh địa hình 3D bằng three.js trong Chromium headless (SwiftShader, không cần GPU) rồi đẩy từng khung JPEG vào ffmpeg.
// Gói trình duyệt (src/lib/scene3d/terrain/entry.ts) đóng bằng esbuild MỘT lần/tiến trình; ô độ cao Terrarium do Node tải + cache.
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import { chromium, type Browser, type Page } from "playwright-core";
import { frameCount, type TerrainConfig } from "@/lib/scene3d/terrain/config";
import { expandBox, TERRAIN_ZOOM, tileKey, tilesCovering, type TileId } from "@/lib/scene3d/terrain/heights";

/** esbuild chạy trong repo dưới Yarn PnP giả của thư mục cha nên không tự tìm được `three` — chỉ thẳng vào bản ESM. */
const THREE_MODULE = path.resolve("node_modules/three/build/three.module.js");
const ENTRY = path.resolve("src/lib/scene3d/terrain/entry.ts");
const FONT_FILE = path.resolve("pipeline/fonts/BeVietnamPro-Bold.ttf");
const ORIGIN = "http://terrain.local";
const FFMPEG = process.env.FFMPEG ?? "ffmpeg";
export const FRAME_TIMEOUT_MS = 10_000;
const TILE_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
const TILE_CONCURRENCY = 8;
const TILE_ATTEMPTS = 3;
const TILE_TIMEOUT_MS = 30_000;
const SWIFTSHADER_ARGS = ["--use-angle=swiftshader", "--use-gl=angle", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-gpu-sandbox"];
const CHROME_NAMES = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"];
const CHROME_APPS = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium"];
const LOG_TAIL = 1500;

/** Không tìm thấy Chrome/Chromium để dựng 3D — bên gọi lùi cảnh về bản đồ 2D. */
export class ChromeNotFoundError extends Error {
  constructor(detail: string) {
    super(`Không có Chrome/Chromium để dựng cảnh 3D (${detail}). Đặt CHROME_PATH hoặc cài: pnpm exec playwright-core install chromium --with-deps`);
    this.name = "ChromeNotFoundError";
  }
}

/** Tìm file chạy Chrome: CHROME_PATH (sai đường dẫn là lỗi, không đoán tiếp) → google-chrome/chromium trong PATH → Chromium của playwright. */
export function findChrome(env: Record<string, string | undefined> = process.env, exists: (file: string) => boolean = existsSync, bundled: () => string = () => chromium.executablePath()): string {
  if (env.CHROME_PATH) {
    if (!exists(env.CHROME_PATH)) throw new ChromeNotFoundError(`CHROME_PATH=${env.CHROME_PATH} không tồn tại`);
    return env.CHROME_PATH;
  }
  const dirs = (env.PATH ?? "").split(path.delimiter).filter(Boolean);
  const found = [...dirs.flatMap((dir) => CHROME_NAMES.map((name) => path.join(dir, name))), ...CHROME_APPS, bundled()].find((file) => exists(file));
  if (!found) throw new ChromeNotFoundError("không thấy trong PATH hay bộ cài playwright");
  return found;
}

export type PhaseSamples = { render: number[]; encode: number[]; transfer: number[]; ffmpeg: number[] };

const MEDIAN = 0.5;
const P95 = 0.95;
const MS_PER_SECOND = 1000;
const INIT_TIMEOUT_FRAMES = 3;

const percentile = (values: number[], p: number) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
};

/** Tóm tắt ms/khung từng pha: trung vị, p95, trung bình. */
export function summarizePhases(samples: PhaseSamples) {
  return Object.fromEntries(
    (Object.keys(samples) as (keyof PhaseSamples)[]).map((phase) => {
      const v = samples[phase];
      return [phase, { p50: percentile(v, MEDIAN), p95: percentile(v, P95), mean: v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0 }];
    }),
  ) as Record<keyof PhaseSamples, { p50: number; p95: number; mean: number }>;
}

export type ThreeRenderInput = {
  /** Thư mục có config.json + texture.png (do scene-terrain.ts ghi). */
  dir: string;
  out: string;
  log?: (text: string) => void;
  width?: number;
  height?: number;
  antialias?: boolean;
  supersample?: number;
  grid?: number;
  /** Chỗ cache ô độ cao; mặc định `<dir>/tiles`. */
  tileDir?: string;
};

export type ThreeRenderResult = { frames: number; renderer: string; totalMs: number; phases: ReturnType<typeof summarizePhases> };

let bundlePromise: Promise<string> | undefined;
/** Đóng gói gói trình duyệt đúng 1 lần/tiến trình. */
function browserBundle(): Promise<string> {
  bundlePromise ??= build({ entryPoints: [ENTRY], bundle: true, alias: { three: THREE_MODULE }, write: false, format: "iife", platform: "browser", target: "es2020", minify: true, logLevel: "silent" }).then(
    (r) => r.outputFiles[0].text,
  );
  bundlePromise.catch(() => (bundlePromise = undefined));
  return bundlePromise;
}

async function downloadTile(id: TileId, file: string): Promise<void> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= TILE_ATTEMPTS; attempt++) {
    try {
      const tileResponse = await fetch(`${TILE_URL}/${id.z}/${id.x}/${id.y}.png`, { headers: { "User-Agent": "bi-studio/1.0" }, signal: AbortSignal.timeout(TILE_TIMEOUT_MS) });
      if (!tileResponse.ok) throw new Error(`HTTP ${tileResponse.status}`);
      await writeFile(`${file}.part`, Buffer.from(await tileResponse.arrayBuffer()));
      await rename(`${file}.part`, file);
      return;
    } catch (e) {
      lastError = e;
    }
  }
  throw new Error(`Không tải được ô độ cao ${tileKey(id)}: ${lastError instanceof Error ? lastError.message : lastError}`);
}

/** Tải (và cache) mọi ô Terrarium phủ khung; trả bảng khoá ô → đường dẫn file. */
async function ensureTiles(config: TerrainConfig, tileDir: string): Promise<Map<string, string>> {
  await mkdir(tileDir, { recursive: true });
  const files = new Map<string, string>();
  const queue = tilesCovering(expandBox(config.bbox), TERRAIN_ZOOM);
  for (const id of queue) files.set(tileKey(id), path.join(tileDir, `${tileKey(id)}.png`));
  const todo = queue.filter((id) => !existsSync(files.get(tileKey(id))!));
  const workers = Array.from({ length: Math.min(TILE_CONCURRENCY, todo.length) }, async () => {
    for (let id = todo.pop(); id; id = todo.pop()) await downloadTile(id, files.get(tileKey(id))!);
  });
  await Promise.all(workers);
  return files;
}

function startEncoder(out: string) {
  // Cùng tham số mã hoá với đường Kaggle (concat -c copy giữa các cảnh cần đồng nhất codec/pix_fmt); out_range=tv để ra yuv420p thường, không phải yuvj420p của mjpeg.
  const args = ["-hide_banner", "-v", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", "25", "-i", "-", "-vf", "scale=out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", out];
  const child = spawn(FFMPEG, args, { stdio: ["pipe", "ignore", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (d: Buffer) => (stderr = (stderr + d).slice(-LOG_TAIL)));
  const closed = new Promise<void>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg lỗi (${code}): ${stderr}`))));
  });
  closed.catch(() => {});
  child.stdin.on("error", () => {});
  return {
    write: (jpeg: Buffer) => new Promise<void>((resolve, reject) => child.stdin.write(jpeg, (e) => (e ? reject(e) : resolve()))),
    finish: () => (child.stdin.end(), closed),
    abort: () => child.kill("SIGKILL"),
  };
}

type PageAssets = { configFile: string; textureFile: string; tiles: Map<string, string>; html: string; script: string };

async function routeAssets(page: Page, assets: PageAssets) {
  const body = new Map<string, { file?: string; text?: string; type: string }>([
    ["/index.html", { text: assets.html, type: "text/html" }],
    ["/bundle.js", { text: assets.script, type: "text/javascript" }],
    ["/config.json", { file: assets.configFile, type: "application/json" }],
    ["/texture.png", { file: assets.textureFile, type: "image/png" }],
    ["/font.ttf", { file: FONT_FILE, type: "font/ttf" }],
  ]);
  const tileFile = (pathname: string) => {
    const key = /^\/tiles\/(.+)\.png$/.exec(pathname)?.[1];
    return key && assets.tiles.has(key) ? { file: assets.tiles.get(key), type: "image/png" } : undefined;
  };
  const assetFor = (pathname: string): { file?: string; text?: string; type: string } | undefined => (pathname.startsWith("/tiles/") ? tileFile(pathname) : body.get(pathname));
  await page.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const entry = assetFor(url.pathname);
    if (!entry) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 200, contentType: entry.type, body: entry.text ?? (await readFile(entry.file!)) });
  });
}

const withTimeout = <T>(work: Promise<T>, ms: number, what: string) => {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(`${what} quá ${ms / MS_PER_SECOND} giây`)), ms)));
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
};

/** SwiftShader ngốn mọi nhân CPU — dựng từng cảnh một dù bên gọi chạy song song. */
let queue: Promise<unknown> = Promise.resolve();
function exclusive<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work, work);
  queue = run.catch(() => {});
  return run;
}

/**
 * Dựng cảnh 3D thành `out` (mp4 25 khung/giây). Ném lỗi khi thiếu Chrome (`ChromeNotFoundError`), tải ô độ cao hỏng,
 * WebGL không chạy, một khung quá 10 giây, hoặc ffmpeg lỗi — bên gọi lùi cảnh về bản đồ 2D.
 */
export function renderTerrainThree(input: ThreeRenderInput): Promise<ThreeRenderResult> {
  return exclusive(() => renderNow(input));
}

async function renderNow({ dir, out, log = () => {}, width = 1920, height = 1080, antialias, supersample, grid, tileDir }: ThreeRenderInput): Promise<ThreeRenderResult> {
  const executablePath = findChrome();
  const startedAt = Date.now();
  const configFile = path.join(dir, "config.json");
  const config = JSON.parse(await readFile(configFile, "utf8")) as TerrainConfig;
  const frames = frameCount(config);
  const [script, tiles] = await Promise.all([browserBundle(), ensureTiles(config, tileDir ?? path.join(dir, "tiles"))]);
  const html = `<!doctype html><meta charset="utf-8"><body style="margin:0"><script src="/bundle.js"></script>`;
  const samples: PhaseSamples = { render: [], encode: [], transfer: [], ffmpeg: [] };
  const digest = createHash("sha256").update(JSON.stringify([config, width, height, antialias, supersample, grid])).update(script);
  for (const asset of [FONT_FILE, path.join(dir, "texture.png"), ...tiles.values()]) {
    digest.update(createHash("sha256").update(await readFile(asset)).digest());
  }
  const key = `three-h264-v1-${digest.digest("hex")}`;
  const directory = path.resolve(".terrain-checkpoints", key);
  const clip = path.join(directory, "scene.mp4");
  const checksum = path.join(directory, "sha256");
  const remote = process.env.ACTIONS_RESULTS_URL && process.env.ACTIONS_RUNTIME_TOKEN ? await import("@actions/cache") : undefined;
  if (!existsSync(checksum) && remote) {
    await remote.restoreCache([directory], key).catch(error => log(`Cache 3D không truy cập được: ${error.message}`));
  }
  if (existsSync(clip) && existsSync(checksum)) {
    const saved = await readFile(checksum, "utf8");
    if (saved === createHash("sha256").update(await readFile(clip)).digest("hex")) {
      await copyFile(clip, out);
      log(`Khôi phục ${frames} khung từ checkpoint 3D ${key.slice(-12)}`);
      return { frames, renderer: "checkpoint", totalMs: Date.now() - startedAt, phases: summarizePhases(samples) };
    }
  }
  const encoder = startEncoder(out);
  let browser: Browser | undefined;
  try {
    browser = await chromium.launch({ executablePath, headless: true, args: SWIFTSHADER_ARGS });
    const page = await browser.newPage({ viewport: { width, height } });
    page.on("pageerror", (e) => log(`[trang] ${e.message}`));
    let pending: Promise<void> = Promise.resolve();
    let ffmpegWait = 0;
    await page.exposeFunction("__pushFrame", (base64: string) => {
      const t = performance.now();
      pending = encoder.write(Buffer.from(base64, "base64")).then(() => void (ffmpegWait += performance.now() - t));
      return pending;
    });
    await routeAssets(page, { configFile, textureFile: path.join(dir, "texture.png"), tiles, html, script });
    await page.goto(`${ORIGIN}/index.html`);
    const info = await withTimeout(page.evaluate((o) => window.initTerrain(o), { width, height, antialias, supersample, grid }), FRAME_TIMEOUT_MS * INIT_TIMEOUT_FRAMES, "Khởi tạo cảnh 3D");
    log(`3D: ${info.totalFrames} khung, bộ vẽ ${info.renderer}`);
    for (let i = 0; i < frames; i++) {
      ffmpegWait = 0;
      const t = performance.now();
      const timing = await withTimeout(page.evaluate((index) => window.renderFrame(index), i), FRAME_TIMEOUT_MS, `Khung ${i}`);
      const total = performance.now() - t;
      samples.render.push(timing.render);
      samples.encode.push(timing.encode);
      samples.ffmpeg.push(ffmpegWait);
      samples.transfer.push(Math.max(0, total - timing.render - timing.encode - ffmpegWait));
    }
    await pending;
    const finishStart = performance.now();
    await encoder.finish();
    try {
      await mkdir(directory, { recursive: true });
      await copyFile(out, clip);
      await writeFile(checksum, createHash("sha256").update(await readFile(clip)).digest("hex"));
      if (remote) await remote.saveCache([directory], key);
    } catch (error) {
      log(`Không lưu được checkpoint 3D: ${String(error)}`);
    }
    const phases = summarizePhases(samples);
    log(`3D xong ${frames} khung trong ${((Date.now() - startedAt) / MS_PER_SECOND).toFixed(1)}s (ffmpeg chốt ${(performance.now() - finishStart).toFixed(0)}ms)`);
    return { frames, renderer: info.renderer, totalMs: Date.now() - startedAt, phases };
  } catch (e) {
    encoder.abort();
    throw e;
  } finally {
    await browser?.close().catch(() => {});
  }
}
