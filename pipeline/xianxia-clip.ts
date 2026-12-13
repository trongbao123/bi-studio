// Chụp khung / xuất clip / poster phim tu tiên bằng Chrome headless: gói trình duyệt `src/lib/scene3d/xianxia/entry.ts` vẽ khung, Node ghi JPEG hoặc đẩy vào ffmpeg.
import { copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import type { XianxiaInitOptions } from "@/lib/scene3d/xianxia/entry";
import { DRAGON_MODEL_URL, type DragonSource } from "@/lib/scene3d/xianxia/dragon-model";
import { POSTER_MAX_BYTES, POSTER_QUALITY_STEPS, POSTER_SHOT_SEC, POSTER_SIZE } from "@/lib/scene3d/xianxia/poster";
import { FILM_READY_REALMS, IMPLEMENTED_REALMS, type RealmId } from "@/lib/scene3d/xianxia/realm";
import { TRANSITION_AT_SEC, XIANXIA_FPS, type XianxiaSceneKey } from "@/lib/scene3d/xianxia/clip-config";
import { assertRendererMatches, attachEncoder, bundleBrowserEntry, captureFrames, chromeLaunchOptions, findChrome, FRAME_TIMEOUT_MS, runFfmpeg, startEncoder, withTimeout, type PhaseSamples } from "./three-browser";

const ENTRY = "src/lib/scene3d/xianxia/entry.ts";
const ORIGIN = "http://xianxia.local";
const PUBLIC_DIR = "public";
const SHOT_SYNTAX = "xianxiashot:<scene>[~<realm>]:<giây>[:<W>x<H>]";
const DEFAULT_WIDTH = 1920;
const DEFAULT_HEIGHT = 1080;
const MAX_SECONDS = 600;
const MIN_SIDE = 320;
const MAX_SIDE = 7680;
/** Khởi tạo cảnh (nạp GLB, biên dịch shader) được chờ gấp bấy nhiêu lần hạn một khung. */
const INIT_TIMEOUT_MULTIPLIER = 3;
const POSTER_SYNTAX = "xianxiaposter[:<cõi>]";
const POSTER_ARG = /^xianxiaposter(?::([^:]*))?$/;
const CLIP_SYNTAX = "xianxiaclip:<realm>[~<realm>]:<giây>[:<W>x<H>]";
const CLIP_SUPERSAMPLE = 1.5;
const CLIP_MIN_SECONDS = 1;
const CLIP_MAX_SECONDS = 60;
const MS_PER_SECOND = 1000;
/** Hạn một khung khi xuất clip (4K siêu lấy mẫu trên SwiftShader có thể chậm hơn hạn chụp ảnh). */
export const XIANXIA_FRAME_TIMEOUT_MS = 30_000;
const SCENE_KEYS = ["stage", "tien-canh", "day-bien", "thu-cac", "bien-may", "tran-phap", "dung-nham"] as const satisfies readonly XianxiaSceneKey[];
const SECONDS_TEXT = /^\d+(\.\d+)?$/;
const WHOLE_SECONDS_TEXT = /^\d+$/;
const CLIP_ARG = /^xianxiaclip:([^:~]+)(?:~([^:~]+))?:([^:]+)(?::(\d+)x(\d+))?$/;
const SHOT_ARG = /^xianxiashot:([^:~]+)(?:~([^:~]+))?:([^:]+)(?::(\d+)x(\d+))?$/;

export type ShotConfig = { scene: XianxiaSceneKey; transitionTo?: RealmId; atSec: number; width: number; height: number; supersample: number };

function syntaxError(arg: string, reason: string): Error {
  return new Error(`Lệnh chụp không hợp lệ "${arg}": ${reason}. Cú pháp: ${SHOT_SYNTAX}`);
}

function isValidSide(side: number): boolean {
  return side % 2 === 0 && side >= MIN_SIDE && side <= MAX_SIDE;
}

function isSceneKey(value: string): value is XianxiaSceneKey {
  return (SCENE_KEYS as readonly string[]).includes(value);
}

/**
 * Đọc `xianxiashot:<scene>[~<realm>]:<giây>[:<W>x<H>]`; mặc định 1920×1080, không siêu lấy mẫu.
 *
 * @remarks `~<realm>` chuyển cảnh sang cõi đó ở giây `TRANSITION_AT_SEC`; cả hai cõi phải quay phim được.
 */
export function parseXianxiaShotArg(arg: string): ShotConfig {
  const match = SHOT_ARG.exec(arg);
  if (!match) throw syntaxError(arg, "sai dạng");
  const [, scene, transitionRealm, secondsText, widthText, heightText] = match;
  if (!isSceneKey(scene)) throw syntaxError(arg, `cõi lạ "${scene}"`);
  if (transitionRealm !== undefined && !(isFilmReadyRealm(scene) && isFilmReadyRealm(transitionRealm))) throw syntaxError(arg, `chuyển cảnh chỉ giữa các cõi quay phim được (${[...FILM_READY_REALMS].join(", ")})`);
  const atSec = SECONDS_TEXT.test(secondsText) ? Number(secondsText) : Number.NaN;
  if (!Number.isFinite(atSec) || atSec > MAX_SECONDS) throw syntaxError(arg, `giây phải từ 0 đến ${MAX_SECONDS}`);
  const width = widthText ? Number(widthText) : DEFAULT_WIDTH;
  const height = heightText ? Number(heightText) : DEFAULT_HEIGHT;
  if (!isValidSide(width) || !isValidSide(height)) throw syntaxError(arg, `W/H phải chẵn trong ${MIN_SIDE}–${MAX_SIDE}`);
  return { scene, ...(transitionRealm === undefined ? {} : { transitionTo: transitionRealm as RealmId }), atSec, width, height, supersample: 1 };
}

/** Dòng log nói rõ rồng nào được dựng; rồng thủ tục kèm lý do để batch không im lặng dùng dự phòng. */
export function describeDragonSource(source: DragonSource): string {
  return source.kind === "model" ? "Rồng: mô hình GLB" : `Rồng: thủ tục (dự phòng, GLB nạp lỗi: ${source.reason})`;
}

const CONSOLE_LABELS: Record<string, string> = { error: "error", warning: "warn" };

/** Dòng log cho console của trang; chỉ error/warning được chuyển tiếp, loại khác trả `null`. */
export function formatPageConsole(type: string, text: string): string | null {
  const label = CONSOLE_LABELS[type];
  return label ? `[trang:${label}] ${text}` : null;
}

export type RouteDeps = { script: string; html: string; readAsset(name: string): Promise<Buffer> };
export type RouteReply = { status: number; contentType: string; body: string | Buffer };

/** Trả lời một request của trang chụp: GLB từ đĩa (lỗi đọc → 404 để fetch không treo), bundle, hoặc html. */
export async function routeResponse(pathname: string, deps: RouteDeps): Promise<RouteReply> {
  if (pathname === DRAGON_MODEL_URL) {
    try {
      return { status: 200, contentType: "model/gltf-binary", body: await deps.readAsset(pathname) };
    } catch {
      return { status: 404, contentType: "text/plain", body: `Không đọc được ${pathname}` };
    }
  }
  const isBundle = pathname === "/bundle.js";
  return { status: 200, contentType: isBundle ? "text/javascript" : "text/html", body: isBundle ? deps.script : deps.html };
}

/** `station` (tuỳ chọn): trạm camera của cõi (một `RealmId`) thay cho trạm mặc định của cảnh. */
export type ShotOptions = { outDir: string; gpu: boolean; station?: RealmId; log: (text: string) => void };

const transitionOf = (to: RealmId | undefined): Pick<XianxiaInitOptions, "transition"> => (to ? { transition: { to, atSec: TRANSITION_AT_SEC } } : {});

/** Tên file ảnh chụp: `<cảnh>[@<trạm>]-t<giây>.jpg`; có trạm thì gắn vào tên để các góc không đè nhau. */
export function shotFileName(parts: { scene: string; atSec: number; station?: string }): string {
  const station = parts.station ? `@${parts.station}` : "";
  return `${parts.scene}${station}-t${parts.atSec}.jpg`;
}

type FilmPageSetup = { script: string; width: number; height: number; log: (text: string) => void };

/** Mở trang Chrome phục vụ gói + GLB từ bộ nhớ/đĩa và chuyển tiếp lỗi/cảnh báo của trang vào log. */
async function openFilmPage(browser: Browser, setup: FilmPageSetup): Promise<Page> {
  const html = `<!doctype html><meta charset="utf-8"><body style="margin:0"><script src="/bundle.js"></script>`;
  const page = await browser.newPage({ viewport: { width: setup.width, height: setup.height } });
  page.on("pageerror", (error) => setup.log(`[trang] ${error.message}`));
  page.on("console", (message) => {
    const line = formatPageConsole(message.type(), message.text());
    if (line) setup.log(line);
  });
  const deps: RouteDeps = { script: setup.script, html, readAsset: (name) => readFile(path.join(PUBLIC_DIR, name)) };
  await page.route(`${ORIGIN}/**`, async (route) => route.fulfill(await routeResponse(new URL(route.request().url()).pathname, deps)));
  return page;
}

/** Khởi tạo cảnh trong trang, ghi log bộ vẽ + nguồn rồng và chặn bộ vẽ phần mềm khi đòi GPU. */
async function initFilmScene(page: Page, options: XianxiaInitOptions, opts: { gpu: boolean; log: (text: string) => void }): Promise<string> {
  const info = await withTimeout(page.evaluate((o) => window.initXianxia(o), options), FRAME_TIMEOUT_MS * INIT_TIMEOUT_MULTIPLIER, "Khởi tạo cảnh tu tiên");
  opts.log(`Bộ vẽ: ${info.renderer}`);
  opts.log(describeDragonSource(info.dragon));
  assertRendererMatches(info.renderer, { gpu: opts.gpu });
  return info.renderer;
}

/** Chụp đúng một khung ở `cfg.atSec` ra `<outDir>/<scene>-t<giây>.jpg`; đòi GPU mà ra bộ vẽ phần mềm thì ném lỗi. */
export async function runXianxiaShot(cfg: ShotConfig, opts: ShotOptions): Promise<{ file: string; renderer: string }> {
  const script = await bundleBrowserEntry(ENTRY);
  const browser = await chromium.launch(chromeLaunchOptions(findChrome(), { gpu: opts.gpu }));
  try {
    const page = await openFilmPage(browser, { script, width: cfg.width, height: cfg.height, log: opts.log });
    let jpeg: Buffer | undefined;
    await page.exposeFunction("__pushFrame", (base64: string) => void (jpeg = Buffer.from(base64, "base64")));
    await page.goto(`${ORIGIN}/index.html`);
    const initOptions = { scene: cfg.scene, station: opts.station, width: cfg.width, height: cfg.height, supersample: cfg.supersample, fps: XIANXIA_FPS, seconds: 1 / XIANXIA_FPS, startSec: cfg.atSec, ...transitionOf(cfg.transitionTo) };
    const renderer = await initFilmScene(page, initOptions, opts);
    const timing = await withTimeout(page.evaluate(() => window.renderFrame(0)), FRAME_TIMEOUT_MS * INIT_TIMEOUT_MULTIPLIER, "Khung chụp");
    opts.log(`Vẽ ${timing.render.toFixed(0)} ms, mã hoá ${timing.encode.toFixed(0)} ms`);
    if (!jpeg) throw new Error("Trang không đẩy khung nào ra");
    await mkdir(opts.outDir, { recursive: true });
    const file = path.join(opts.outDir, shotFileName({ scene: cfg.scene, atSec: cfg.atSec, station: opts.station }));
    await writeFile(file, jpeg);
    return { file, renderer };
  } finally {
    await browser.close().catch(() => {});
  }
}

export type ClipConfig = { realm: RealmId; transitionTo?: RealmId; seconds: number; fps: number; width: number; height: number; supersample: number };

function clipSyntaxError(arg: string, reason: string): Error {
  return new Error(`Lệnh clip không hợp lệ "${arg}": ${reason}. Cú pháp: ${CLIP_SYNTAX}`);
}

function isFilmReadyRealm(value: string): value is RealmId {
  return (FILM_READY_REALMS as ReadonlySet<string>).has(value);
}

function unknownRealmReason(realm: string): string {
  return `cõi "${realm}" chưa dựng hoặc không có (cõi quay phim được: ${[...FILM_READY_REALMS].join(", ")})`;
}

/**
 * Đọc `xianxiaclip:<realm>[~<realm>]:<giây>[:<W>x<H>]`; mặc định 25 fps, 1920×1080, siêu lấy mẫu 1,5; giây nguyên 1–60, chỉ cõi đăng ký trong `FILM_READY_REALMS`.
 *
 * @remarks `~<realm>` chuyển cảnh sang cõi đó ở giây `TRANSITION_AT_SEC`.
 */
export function parseXianxiaClipArg(arg: string): ClipConfig {
  const match = CLIP_ARG.exec(arg);
  if (!match) throw clipSyntaxError(arg, "sai dạng");
  const [, realm, transitionRealm, secondsText, widthText, heightText] = match;
  if (!isFilmReadyRealm(realm)) throw clipSyntaxError(arg, unknownRealmReason(realm));
  if (transitionRealm !== undefined && !isFilmReadyRealm(transitionRealm)) throw clipSyntaxError(arg, unknownRealmReason(transitionRealm));
  const seconds = WHOLE_SECONDS_TEXT.test(secondsText) ? Number(secondsText) : Number.NaN;
  if (!(seconds >= CLIP_MIN_SECONDS && seconds <= CLIP_MAX_SECONDS)) throw clipSyntaxError(arg, `giây phải là số nguyên ${CLIP_MIN_SECONDS}–${CLIP_MAX_SECONDS}`);
  const width = widthText ? Number(widthText) : DEFAULT_WIDTH;
  const height = heightText ? Number(heightText) : DEFAULT_HEIGHT;
  if (!isValidSide(width) || !isValidSide(height)) throw clipSyntaxError(arg, `W/H phải chẵn trong ${MIN_SIDE}–${MAX_SIDE}`);
  return { realm, ...(transitionRealm === undefined ? {} : { transitionTo: transitionRealm }), seconds, fps: XIANXIA_FPS, width, height, supersample: CLIP_SUPERSAMPLE };
}

/** Số khung của clip: `round(giây × fps)`. */
export function clipFrameCount(config: ClipConfig): number {
  return Math.round(config.seconds * config.fps);
}

export type ClipOptions = { out: string; gpu: boolean; station?: RealmId; log: (text: string) => void };

function meanMs(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
}

function describePhases(samples: PhaseSamples): string {
  const phases = Object.entries(samples).map(([name, values]) => `${name} ${meanMs(values).toFixed(0)}`);
  return `TB mỗi khung (ms): ${phases.join(", ")}`;
}

/**
 * Xuất clip `config.seconds` giây ra mp4 `opts.out`, khung `i` vẽ ở t = i/fps.
 *
 * @remarks Phải vẽ tuần tự từ t=0: chuyến bay chuyển cõi trong `world.renderAt` bắt đầu ở t của khung đầu tiên sau mốc chuyển và
 * phụ thuộc lịch sử các lần vẽ khi đang bay, nên nhảy cóc hay vẽ song song sẽ cho khung khác. Đòi GPU mà ra bộ vẽ phần mềm thì ném lỗi trước khi vẽ.
 */
export async function runXianxiaClip(config: ClipConfig, opts: ClipOptions): Promise<{ frames: number; renderer: string; totalMs: number }> {
  const startedAt = performance.now();
  const frames = clipFrameCount(config);
  const script = await bundleBrowserEntry(ENTRY);
  await mkdir(path.dirname(opts.out), { recursive: true });
  const browser = await chromium.launch(chromeLaunchOptions(findChrome(), { gpu: opts.gpu }));
  const encoder = startEncoder(opts.out, config.fps);
  try {
    const page = await openFilmPage(browser, { script, width: config.width, height: config.height, log: opts.log });
    const sink = await attachEncoder(page, encoder);
    await page.goto(`${ORIGIN}/index.html`);
    const initOptions = { scene: config.realm, station: opts.station, width: config.width, height: config.height, supersample: config.supersample, fps: config.fps, seconds: config.seconds, startSec: 0, ...transitionOf(config.transitionTo) };
    const renderer = await initFilmScene(page, initOptions, opts);
    const samples = await captureFrames(page, sink, { frames, timeoutMs: XIANXIA_FRAME_TIMEOUT_MS });
    await sink.drained();
    await encoder.finish();
    opts.log(describePhases(samples));
    const totalMs = performance.now() - startedAt;
    opts.log(`Xong ${frames} khung trong ${(totalMs / MS_PER_SECOND).toFixed(1)} s`);
    return { frames, renderer, totalMs };
  } catch (error) {
    encoder.abort();
    await rm(opts.out, { force: true });
    throw error;
  } finally {
    await browser.close().catch(() => {});
  }
}

/** Tham số ffmpeg đổi ảnh chụp thành poster webp `POSTER_SIZE` ở chất lượng `quality`. */
export function posterWebpArgs(input: string, output: string, quality: number): string[] {
  return ["-i", input, "-vf", `scale=${POSTER_SIZE.width}:${POSTER_SIZE.height}`, "-frames:v", "1", "-c:v", "libwebp", "-quality", String(quality), output];
}

export type PosterOptions = { outDir: string; gpu: boolean; log: (text: string) => void };

function posterSyntaxError(arg: string, reason: string): Error {
  return new Error(`Lệnh poster không hợp lệ "${arg}": ${reason}. Cú pháp: ${POSTER_SYNTAX}`);
}

/** Đọc `xianxiaposter[:<cõi>]`: không chỉ cõi → mọi cõi `IMPLEMENTED_REALMS`; có cõi → đúng cõi đó, phải thuộc `FILM_READY_REALMS`. */
export function parseXianxiaPosterArg(arg: string): RealmId[] {
  const match = POSTER_ARG.exec(arg);
  if (!match) throw posterSyntaxError(arg, "sai dạng");
  const realm = match[1];
  if (realm === undefined) return [...IMPLEMENTED_REALMS];
  if (!isFilmReadyRealm(realm)) throw posterSyntaxError(arg, unknownRealmReason(realm));
  return [realm];
}

export type EncodePosterOptions = { input: string; output: string; workDir: string; log: (text: string) => void };

/**
 * Thử lần lượt `POSTER_QUALITY_STEPS` trong `workDir` tới khi file ≤ `POSTER_MAX_BYTES` rồi mới chép sang `output`;
 * không mức nào đạt thì ném lỗi và poster cũ ở `output` giữ nguyên.
 */
export async function encodePoster({ input, output, workDir, log }: EncodePosterOptions): Promise<void> {
  const candidate = path.join(workDir, path.basename(output));
  for (const quality of POSTER_QUALITY_STEPS) {
    await runFfmpeg(posterWebpArgs(input, candidate, quality));
    const { size } = await stat(candidate);
    log(`Poster ${path.basename(output)} chất lượng ${quality}: ${size} byte`);
    if (size <= POSTER_MAX_BYTES) {
      await copyFile(candidate, output);
      return;
    }
  }
  throw new Error(`Poster ${output} vẫn quá ${POSTER_MAX_BYTES} byte ở chất lượng thấp nhất ${POSTER_QUALITY_STEPS[POSTER_QUALITY_STEPS.length - 1]}`);
}

/** Sinh poster webp cho các cõi `opts.realms` (chụp ở `POSTER_SHOT_SEC` của từng cõi) vào `opts.outDir`; trả danh sách file. */
export async function runXianxiaPoster(opts: PosterOptions & { realms: readonly RealmId[] }): Promise<string[]> {
  await mkdir(opts.outDir, { recursive: true });
  const workDir = await mkdtemp(path.join(os.tmpdir(), "xianxia-poster-"));
  try {
    const files: string[] = [];
    for (const realm of opts.realms) {
      const shot = await runXianxiaShot({ scene: realm, atSec: POSTER_SHOT_SEC[realm], width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT, supersample: CLIP_SUPERSAMPLE }, { outDir: workDir, gpu: opts.gpu, log: opts.log });
      const output = path.join(opts.outDir, `${realm}.webp`);
      await encodePoster({ input: shot.file, output, workDir, log: opts.log });
      files.push(output);
    }
    return files;
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}
