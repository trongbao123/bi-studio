// Phần dùng chung để dựng cảnh three.js trong Chrome headless rồi đẩy khung JPEG vào ffmpeg: tìm Chrome, đóng gói esbuild, tham số khởi chạy, bộ mã hoá, vòng chụp khung.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { build, type Plugin } from "esbuild";
import { chromium, type LaunchOptions, type Page } from "playwright-core";

const FFMPEG = process.env.FFMPEG ?? "ffmpeg";
const MS_PER_SECOND = 1000;
const LOG_TAIL = 1500;
export const FRAME_TIMEOUT_MS = 10_000;

const THREE_MODULE = path.resolve("node_modules/three/build/three.module.js");
const THREE_JSM_DIR = path.resolve("node_modules/three/examples/jsm");
const SWIFTSHADER_ARGS = ["--use-angle=swiftshader", "--use-gl=angle", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-gpu-sandbox"];
const GPU_ARGS = ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"];
const SOFTWARE_RENDERER = /SwiftShader|llvmpipe|Microsoft Basic Render/i;
/** Trang báo tên này khi Chrome không cung cấp WEBGL_debug_renderer_info — không chứng minh được là GPU. */
const UNKNOWN_RENDERER = "unknown";
const CHROME_NAMES = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome.exe"];
const CHROME_APPS = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium"];
const WINDOWS_CHROME_DIRS = ["C:/Program Files/Google/Chrome/Application", "C:/Program Files (x86)/Google/Chrome/Application"];
const LOCAL_APP_CHROME_DIR = "Google/Chrome/Application";

/** Không tìm thấy Chrome/Chromium để dựng 3D — bên gọi lùi cảnh về bản đồ 2D. */
export class ChromeNotFoundError extends Error {
  constructor(detail: string) {
    super(`Không có Chrome/Chromium để dựng cảnh 3D (${detail}). Đặt CHROME_PATH hoặc cài: pnpm exec playwright-core install chromium --with-deps`);
    this.name = "ChromeNotFoundError";
  }
}

function listWindowsChromes(env: Record<string, string | undefined>): string[] {
  const localDirs = env.LOCALAPPDATA ? [path.join(env.LOCALAPPDATA, LOCAL_APP_CHROME_DIR)] : [];
  return [...WINDOWS_CHROME_DIRS, ...localDirs].map((dir) => path.join(dir, "chrome.exe"));
}

/** Tìm file chạy Chrome: CHROME_PATH (sai đường dẫn là lỗi, không đoán tiếp) → Chrome trong PATH → Chrome cài sẵn (macOS/Windows) → Chromium của playwright. */
export function findChrome(env: Record<string, string | undefined> = process.env, exists: (file: string) => boolean = existsSync, bundled: () => string = () => chromium.executablePath()): string {
  if (env.CHROME_PATH) {
    if (!exists(env.CHROME_PATH)) throw new ChromeNotFoundError(`CHROME_PATH=${env.CHROME_PATH} không tồn tại`);
    return env.CHROME_PATH;
  }
  const dirs = (env.PATH ?? "").split(path.delimiter).filter(Boolean);
  const candidates = [...dirs.flatMap((dir) => CHROME_NAMES.map((name) => path.join(dir, name))), ...CHROME_APPS, ...listWindowsChromes(env), bundled()];
  const found = candidates.find((file) => exists(file));
  if (!found) throw new ChromeNotFoundError("không thấy trong PATH hay bộ cài playwright");
  return found;
}

/** esbuild chạy dưới Yarn PnP giả của thư mục cha nên không tự tìm được `three` — chỉ thẳng vào bản ESM và thư mục jsm. */
export const threeResolvePlugin: Plugin = {
  name: "three-resolve",
  setup(builder) {
    builder.onResolve({ filter: /^three$/ }, () => ({ path: THREE_MODULE }));
    builder.onResolve({ filter: /^three\/examples\/jsm\/(.*)$/ }, (args) => ({ path: path.join(THREE_JSM_DIR, args.path.replace(/^three\/examples\/jsm\//, "")) }));
  },
};

const bundleCache = new Map<string, Promise<string>>();

/** Đóng gói entry trình duyệt thành iife, cache theo đường dẫn entry (một lần/tiến trình); lỗi thì bỏ cache để lần sau thử lại. */
export function bundleBrowserEntry(entry: string): Promise<string> {
  const entryPath = path.resolve(entry);
  const cached = bundleCache.get(entryPath);
  if (cached) return cached;
  const bundle = build({ entryPoints: [entryPath], bundle: true, plugins: [threeResolvePlugin], write: false, format: "iife", platform: "browser", target: "es2020", minify: true, logLevel: "silent" }).then((result) => result.outputFiles[0].text);
  bundleCache.set(entryPath, bundle);
  bundle.catch(() => bundleCache.delete(entryPath));
  return bundle;
}

export type ChromeMode = { gpu: boolean };

/** Tham số mở Chrome: luôn headless; `gpu:true` dùng card đồ hoạ thật qua ANGLE/D3D11, ngược lại SwiftShader (CPU). */
export function chromeLaunchOptions(executablePath: string, mode: ChromeMode): LaunchOptions {
  return { executablePath, headless: true, args: mode.gpu ? GPU_ARGS : SWIFTSHADER_ARGS };
}

/** Đòi GPU mà Chrome rơi về bộ vẽ phần mềm (hoặc không báo được bộ vẽ) thì ném lỗi, để không dựng nhầm chậm mà tưởng nhanh. */
export function assertRendererMatches(renderer: string, mode: ChromeMode): void {
  if (mode.gpu && (renderer === UNKNOWN_RENDERER || SOFTWARE_RENDERER.test(renderer))) throw new Error(`Chrome không dùng GPU: ${renderer}`);
}

/** Tham số ffmpeg ghép luồng JPEG thành mp4 — cùng mã hoá với đường Kaggle (concat -c copy cần đồng nhất codec/pix_fmt); out_range=tv để ra yuv420p thường, không phải yuvj420p của mjpeg. */
export function encoderArgs(out: string, fps: number): string[] {
  return ["-hide_banner", "-v", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(fps), "-i", "-", "-vf", "scale=out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", out];
}

/** Chạy ffmpeg một lần với `args`; thoát khác 0 thì ném lỗi kèm đuôi stderr. */
export function runFfmpeg(args: string[]): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(FFMPEG, ["-hide_banner", "-v", "error", "-y", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (d: Buffer) => (stderr = (stderr + d).slice(-LOG_TAIL)));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg lỗi (${code}): ${stderr}`))));
  });
}

export type Encoder = { write(jpeg: Buffer): Promise<void>; finish(): Promise<void>; abort(): void };

/** Mở ffmpeg nhận JPEG qua stdin, ra mp4 `fps` khung/giây ở `out`; `finish` ném lỗi nếu ffmpeg thoát khác 0. */
export function startEncoder(out: string, fps: number): Encoder {
  const child = spawn(FFMPEG, encoderArgs(out, fps), { stdio: ["pipe", "ignore", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (d: Buffer) => (stderr = (stderr + d).slice(-LOG_TAIL)));
  const closed = new Promise<void>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg lỗi (${code}): ${stderr}`))));
  });
  closed.catch(() => {});
  child.stdin.on("error", () => {});
  return {
    write: (jpeg) => new Promise<void>((resolve, reject) => child.stdin.write(jpeg, (e) => (e ? reject(e) : resolve()))),
    finish: () => (child.stdin.end(), closed),
    abort: () => child.kill("SIGKILL"),
  };
}

export type PhaseSamples = { render: number[]; encode: number[]; transfer: number[]; ffmpeg: number[] };

export type FrameSink = {
  /** Chờ khung JPEG cuối cùng ghi xong vào ffmpeg. */
  drained(): Promise<void>;
  /** ms đã chờ ffmpeg kể từ lần gọi trước, rồi đặt lại về 0. */
  takeWaitMs(): number;
};

/** Nối `window.__pushFrame` của trang với bộ mã hoá: mỗi khung base64 thành JPEG ghi vào ffmpeg. */
export async function attachEncoder(page: Page, encoder: Encoder): Promise<FrameSink> {
  let pending: Promise<void> = Promise.resolve();
  let waitMs = 0;
  await page.exposeFunction("__pushFrame", (base64: string) => {
    const startedAt = performance.now();
    pending = encoder.write(Buffer.from(base64, "base64")).then(() => void (waitMs += performance.now() - startedAt));
    return pending;
  });
  return {
    drained: () => pending,
    takeWaitMs: () => {
      const taken = waitMs;
      waitMs = 0;
      return taken;
    },
  };
}

export type CaptureOptions = { frames: number; timeoutMs: number };

/** Gọi `window.renderFrame(i)` lần lượt cho mọi khung, mỗi khung có hạn `timeoutMs`; trả ms từng pha để tóm tắt. */
export async function captureFrames(page: Page, sink: FrameSink, opts: CaptureOptions): Promise<PhaseSamples> {
  const samples: PhaseSamples = { render: [], encode: [], transfer: [], ffmpeg: [] };
  sink.takeWaitMs();
  for (let index = 0; index < opts.frames; index++) {
    const startedAt = performance.now();
    const timing = await withTimeout(page.evaluate((frame) => window.renderFrame(frame), index), opts.timeoutMs, `Khung ${index}`);
    const total = performance.now() - startedAt;
    const ffmpegWait = sink.takeWaitMs();
    samples.render.push(timing.render);
    samples.encode.push(timing.encode);
    samples.ffmpeg.push(ffmpegWait);
    samples.transfer.push(Math.max(0, total - timing.render - timing.encode - ffmpegWait));
  }
  return samples;
}

/** Ném lỗi "<what> quá N giây" nếu `work` chưa xong sau `ms`. */
export const withTimeout = <T>(work: Promise<T>, ms: number, what: string) => {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(`${what} quá ${ms / MS_PER_SECOND} giây`)), ms)));
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
};

let queue: Promise<unknown> = Promise.resolve();
/** Dựng từng cảnh một dù bên gọi chạy song song (SwiftShader ngốn mọi nhân CPU, GPU cũng chỉ một phiên). */
export function exclusive<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work, work);
  queue = run.catch(() => {});
  return run;
}
