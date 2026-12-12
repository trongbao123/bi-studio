// Chụp khung phim tu tiên bằng Chrome headless: gói trình duyệt `src/lib/scene3d/xianxia/entry.ts` vẽ khung ở giây `atSec`, Node ghi ra JPEG.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import { DRAGON_MODEL_URL, type DragonSource } from "@/lib/scene3d/xianxia/dragon-model";
import type { RealmId } from "@/lib/scene3d/xianxia/realm";
import { XIANXIA_FPS, type XianxiaSceneKey } from "@/lib/scene3d/xianxia/clip-config";
import { assertRendererMatches, bundleBrowserEntry, chromeLaunchOptions, findChrome, FRAME_TIMEOUT_MS, withTimeout } from "./three-browser";

const ENTRY = "src/lib/scene3d/xianxia/entry.ts";
const ORIGIN = "http://xianxia.local";
const PUBLIC_DIR = "public";
const SHOT_SYNTAX = "xianxiashot:<scene>:<giây>[:<W>x<H>]";
const DEFAULT_WIDTH = 1920;
const DEFAULT_HEIGHT = 1080;
const MAX_SECONDS = 600;
const MIN_SIDE = 320;
const MAX_SIDE = 7680;
const INIT_TIMEOUT_FRAMES = 3;
const SCENE_KEYS = ["stage", "tien-canh", "day-bien", "thu-cac", "bien-may", "tran-phap", "dung-nham"] as const satisfies readonly XianxiaSceneKey[];
const SHOT_ARG = /^xianxiashot:([^:]+):([^:]+)(?::(\d+)x(\d+))?$/;

export type ShotConfig = { scene: XianxiaSceneKey; atSec: number; width: number; height: number; supersample: number };

function syntaxError(arg: string, reason: string): Error {
  return new Error(`Lệnh chụp không hợp lệ "${arg}": ${reason}. Cú pháp: ${SHOT_SYNTAX}`);
}

function isValidSide(side: number): boolean {
  return side % 2 === 0 && side >= MIN_SIDE && side <= MAX_SIDE;
}

function isSceneKey(value: string): value is XianxiaSceneKey {
  return (SCENE_KEYS as readonly string[]).includes(value);
}

/** Đọc `xianxiashot:<scene>:<giây>[:<W>x<H>]`; mặc định 1920×1080, không siêu lấy mẫu. */
export function parseXianxiaShotArg(arg: string): ShotConfig {
  const match = SHOT_ARG.exec(arg);
  if (!match) throw syntaxError(arg, "sai dạng");
  const [, scene, secondsText, widthText, heightText] = match;
  if (!isSceneKey(scene)) throw syntaxError(arg, `cõi lạ "${scene}"`);
  const atSec = Number(secondsText);
  if (!Number.isFinite(atSec) || atSec < 0 || atSec > MAX_SECONDS) throw syntaxError(arg, `giây phải từ 0 đến ${MAX_SECONDS}`);
  const width = widthText ? Number(widthText) : DEFAULT_WIDTH;
  const height = heightText ? Number(heightText) : DEFAULT_HEIGHT;
  if (!isValidSide(width) || !isValidSide(height)) throw syntaxError(arg, `W/H phải chẵn trong ${MIN_SIDE}–${MAX_SIDE}`);
  return { scene, atSec, width, height, supersample: 1 };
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

/** Tên file ảnh chụp: `<cảnh>[@<trạm>]-t<giây>.jpg`; có trạm thì gắn vào tên để các góc không đè nhau. */
export function shotFileName(parts: { scene: string; atSec: number; station?: string }): string {
  const station = parts.station ? `@${parts.station}` : "";
  return `${parts.scene}${station}-t${parts.atSec}.jpg`;
}

/** Chụp đúng một khung ở `cfg.atSec` ra `<outDir>/<scene>-t<giây>.jpg`; đòi GPU mà ra bộ vẽ phần mềm thì ném lỗi. */
export async function runXianxiaShot(cfg: ShotConfig, opts: ShotOptions): Promise<{ file: string; renderer: string }> {
  const script = await bundleBrowserEntry(ENTRY);
  const html = `<!doctype html><meta charset="utf-8"><body style="margin:0"><script src="/bundle.js"></script>`;
  const browser = await chromium.launch(chromeLaunchOptions(findChrome(), { gpu: opts.gpu }));
  try {
    const page = await browser.newPage({ viewport: { width: cfg.width, height: cfg.height } });
    page.on("pageerror", (error) => opts.log(`[trang] ${error.message}`));
    page.on("console", (message) => {
      const line = formatPageConsole(message.type(), message.text());
      if (line) opts.log(line);
    });
    let jpeg: Buffer | undefined;
    await page.exposeFunction("__pushFrame", (base64: string) => void (jpeg = Buffer.from(base64, "base64")));
    const deps: RouteDeps = { script, html, readAsset: (name) => readFile(path.join(PUBLIC_DIR, name)) };
    await page.route(`${ORIGIN}/**`, async (route) => route.fulfill(await routeResponse(new URL(route.request().url()).pathname, deps)));
    await page.goto(`${ORIGIN}/index.html`);
    const initOptions = { scene: cfg.scene, station: opts.station, width: cfg.width, height: cfg.height, supersample: cfg.supersample, fps: XIANXIA_FPS, seconds: 1 / XIANXIA_FPS, startSec: cfg.atSec };
    const info = await withTimeout(page.evaluate((o) => window.initXianxia(o), initOptions), FRAME_TIMEOUT_MS * INIT_TIMEOUT_FRAMES, "Khởi tạo cảnh tu tiên");
    opts.log(`Bộ vẽ: ${info.renderer}`);
    opts.log(describeDragonSource(info.dragon));
    assertRendererMatches(info.renderer, { gpu: opts.gpu });
    const timing = await withTimeout(page.evaluate(() => window.renderFrame(0)), FRAME_TIMEOUT_MS * INIT_TIMEOUT_FRAMES, "Khung chụp");
    opts.log(`Vẽ ${timing.render.toFixed(0)} ms, mã hoá ${timing.encode.toFixed(0)} ms`);
    if (!jpeg) throw new Error("Trang không đẩy khung nào ra");
    await mkdir(opts.outDir, { recursive: true });
    const file = path.join(opts.outDir, shotFileName({ scene: cfg.scene, atSec: cfg.atSec, station: opts.station }));
    await writeFile(file, jpeg);
    return { file, renderer: info.renderer };
  } finally {
    await browser.close().catch(() => {});
  }
}
