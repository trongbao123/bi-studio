// Điểm vào của gói chạy trong trình duyệt (esbuild đóng thành 1 file): nạp config/texture/font/ô độ cao từ cùng origin,
// dựng cảnh một lần, rồi `window.renderFrame(i)` vẽ đúng khung i và đẩy JPEG (base64) ra `window.__pushFrame`.
import * as THREE from "three";
import { buildTerrainScene, DEFAULT_GRID, type TerrainScene } from "./build-scene";
import type { TerrainConfig } from "./config";
import { createHeightField, decodeTileHeights, expandBox, TERRAIN_ZOOM, tileKey, tilesCovering, TILE_SIZE } from "./heights";

export const LABEL_FONT_FAMILY = "BeVietnamPro-Bold";
export const JPEG_QUALITY = 0.92;
const DATA_URL_PREFIX = "data:image/jpeg;base64,";

export type TerrainInitOptions = {
  width: number;
  height: number;
  antialias?: boolean;
  /** Vẽ ở kích thước ×n rồi thu nhỏ về `width`×`height` (khử răng cưa bằng siêu lấy mẫu). */
  supersample?: number;
  grid?: number;
};

/** Thời gian mỗi pha trong trang (ms) của một khung. */
export type FrameTiming = { render: number; encode: number };

declare global {
  interface Window {
    initTerrain(options: TerrainInitOptions): Promise<{ totalFrames: number; renderer: string }>;
    renderFrame(index: number): Promise<FrameTiming>;
    __pushFrame(base64Jpeg: string): Promise<void>;
  }
}

type Session = { built: TerrainScene; renderer: THREE.WebGLRenderer; output: HTMLCanvasElement; copy?: CanvasRenderingContext2D; size: { width: number; height: number } };
let session: Session | undefined;
const probe = new Uint8Array(4);

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Không tải được ${url}: ${response.status}`);
  return (await response.json()) as T;
}

async function loadTileHeights(url: string): Promise<Float32Array> {
  const tileResponse = await fetch(url);
  if (!tileResponse.ok) throw new Error(`Thiếu dữ liệu độ cao tại ${url} (HTTP ${tileResponse.status}).`);
  const bitmap = await createImageBitmap(await tileResponse.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const canvas = new OffscreenCanvas(TILE_SIZE, TILE_SIZE);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  return decodeTileHeights(ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE).data);
}

async function initTerrain(options: TerrainInitOptions) {
  const config = await fetchJson<TerrainConfig>("/config.json");
  const font = new FontFace(LABEL_FONT_FAMILY, "url(/font.ttf)");
  document.fonts.add(await font.load());
  const texture = await new THREE.TextureLoader().loadAsync("/texture.png");
  const tiles = new Map<string, Float32Array>();
  await Promise.all(
    tilesCovering(expandBox(config.bbox), TERRAIN_ZOOM).map(async (id) => {
      const heights = await loadTileHeights(`/tiles/${tileKey(id)}.png`);
      tiles.set(tileKey(id), heights);
    }),
  );
  const built = buildTerrainScene({ config, texture, field: createHeightField(TERRAIN_ZOOM, tiles), labelFont: LABEL_FONT_FAMILY, grid: options.grid ?? DEFAULT_GRID });

  const ss = options.supersample ?? 1;
  const canvas = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: options.antialias ?? false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.setSize(options.width * ss, options.height * ss, false);
  const output = ss === 1 ? canvas : Object.assign(document.createElement("canvas"), { width: options.width, height: options.height });
  const copy = ss === 1 ? undefined : output.getContext("2d")!;
  if (copy) copy.imageSmoothingQuality = "high";
  session = { built, renderer, output, copy, size: { width: options.width, height: options.height } };
  const gl = renderer.getContext();
  const debug = gl.getExtension("WEBGL_debug_renderer_info");
  return { totalFrames: built.totalFrames, renderer: String(debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : "unknown") };
}

const blobToBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).slice(DATA_URL_PREFIX.length));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

async function renderFrame(index: number): Promise<FrameTiming> {
  if (!session) throw new Error("Chưa gọi initTerrain");
  const { built, renderer, output, copy, size } = session;
  const t0 = performance.now();
  built.setFrame(index);
  renderer.render(built.scene, built.camera);
  if (copy) copy.drawImage(renderer.domElement, 0, 0, size.width, size.height);
  // finish() không chặn trên SwiftShader — đọc 1 điểm ảnh mới buộc GPU giả lập vẽ xong, để đo đúng pha vẽ.
  const gl = renderer.getContext();
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, probe);
  const t1 = performance.now();
  const blob = await new Promise<Blob>((resolve, reject) => output.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob trả null"))), "image/jpeg", JPEG_QUALITY));
  const base64 = await blobToBase64(blob);
  const t2 = performance.now();
  await window.__pushFrame(base64);
  return { render: t1 - t0, encode: t2 - t1 };
}

window.initTerrain = initTerrain;
window.renderFrame = renderFrame;
