// Độ cao thật từ ô Terrarium + hệ toạ độ cảnh. Port từ kaggle/terrain/scene.py (K, VEXAG, MARGIN, ZOOM, chiếu Mercator).
// Toạ độ cảnh (three.js, Y hướng lên): X = đông, Z = −bắc, Y = độ cao × phóng đại.
import type { TerrainBox } from "./config";

/** Mặt đất phủ rộng hơn khung 60% để máy quay không bao giờ thấy mép. */
export const TERRAIN_MARGIN = 0.6;
/** Phóng đại chiều cao cho núi rõ. */
export const TERRAIN_VEXAG = 4;
/** Đơn vị cảnh / 1 độ vĩ. */
export const UNITS_PER_DEGREE = 100;
export const TERRAIN_ZOOM = 10;
export const TILE_SIZE = 256;
const METERS_PER_DEGREE = 111_000;
/** Đơn vị cảnh / 1 mét độ cao (đã nhân phóng đại). */
export const UNITS_PER_METER = (UNITS_PER_DEGREE / METERS_PER_DEGREE) * TERRAIN_VEXAG;
const DEG_TO_RAD = Math.PI / 180;
const TERRARIUM_OFFSET = 32768;
const BYTES_PER_PIXEL = 4;
const BYTE_RANGE = 256;

/** Độ cao (m) từ một điểm ảnh Terrarium. */
export function decodeTerrarium(r: number, g: number, b: number): number {
  return r * BYTE_RANGE + g + b / BYTE_RANGE - TERRARIUM_OFFSET;
}

/** Toạ độ ô (số thực) của một điểm kinh/vĩ ở mức zoom `z` — chiếu Mercator. */
export function tileXY(lon: number, lat: number, z: number): { x: number; y: number } {
  const n = 2 ** z;
  const latRad = lat * DEG_TO_RAD;
  return { x: ((lon + 180) / 360) * n, y: ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n };
}

/** Khung nới thêm `margin` (tỉ lệ theo cạnh) về mọi phía. */
export function expandBox(box: TerrainBox, margin = TERRAIN_MARGIN): TerrainBox {
  const dx = ((box.e - box.w) * margin) / 2;
  const dy = ((box.n - box.s) * margin) / 2;
  return { w: box.w - dx, e: box.e + dx, s: box.s - dy, n: box.n + dy };
}

export type TileId = { z: number; x: number; y: number };

export function tileKey({ z, x, y }: TileId): string {
  return `${z}_${x}_${y}`;
}

/** Mọi ô Terrarium phủ khung `box` ở mức zoom `z`. */
export function tilesCovering(box: TerrainBox, z: number): TileId[] {
  const last = 2 ** z - 1;
  const nw = tileXY(box.w, box.n, z);
  const se = tileXY(box.e, box.s, z);
  const tiles: TileId[] = [];
  for (let y = Math.max(0, Math.floor(nw.y)); y <= Math.min(last, Math.floor(se.y)); y++)
    for (let x = Math.max(0, Math.floor(nw.x)); x <= Math.min(last, Math.floor(se.x)); x++) tiles.push({ z, x, y });
  return tiles;
}

/** Giải mã RGBA của một ô PNG (256×256) thành mảng độ cao (m). */
export function decodeTileHeights(rgba: ArrayLike<number>): Float32Array {
  const heights = new Float32Array(TILE_SIZE * TILE_SIZE);
  for (let i = 0; i < heights.length; i++) {
    const o = i * BYTES_PER_PIXEL;
    heights[i] = decodeTerrarium(rgba[o], rgba[o + 1], rgba[o + 2]);
  }
  return heights;
}

export type HeightField = {
  /** Độ cao (m) tại kinh/vĩ, nội suy song tuyến; dưới mực nước biển tính 0. */
  heightAt(lon: number, lat: number): number;
};

/** Trường độ cao từ các ô đã giải mã (khoá `tileKey`). Ô thiếu → lấy điểm gần nhất có dữ liệu, không có nữa → 0. */
export function createHeightField(z: number, tiles: ReadonlyMap<string, Float32Array>): HeightField {
  const last = 2 ** z * TILE_SIZE - 1;
  const pixel = (gx: number, gy: number): number | undefined => {
    const px = Math.min(last, Math.max(0, gx));
    const py = Math.min(last, Math.max(0, gy));
    const tile = tiles.get(tileKey({ z, x: Math.floor(px / TILE_SIZE), y: Math.floor(py / TILE_SIZE) }));
    return tile?.[(py % TILE_SIZE) * TILE_SIZE + (px % TILE_SIZE)];
  };
  return {
    heightAt(lon, lat) {
      const { x, y } = tileXY(lon, lat, z);
      const fx = x * TILE_SIZE - 0.5;
      const fy = y * TILE_SIZE - 0.5;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const tx = fx - x0;
      const ty = fy - y0;
      const h00 = pixel(x0, y0);
      const h10 = pixel(x0 + 1, y0) ?? h00;
      const h01 = pixel(x0, y0 + 1) ?? h00;
      const h11 = pixel(x0 + 1, y0 + 1) ?? h00;
      if (h00 === undefined || h10 === undefined || h01 === undefined || h11 === undefined) return 0;
      const top = h00 + (h10 - h00) * tx;
      const bottom = h01 + (h11 - h01) * tx;
      return Math.max(0, top + (bottom - top) * ty);
    },
  };
}

/** Hệ quy chiếu cảnh: gốc ở tâm khung gốc, kinh độ nhân cos(vĩ độ giữa) để không bị dẹt. */
export type SceneFrame = { lon0: number; lat0: number; cos: number };

export function sceneFrameFor(box: TerrainBox): SceneFrame {
  return { lon0: (box.w + box.e) / 2, lat0: (box.s + box.n) / 2, cos: Math.cos((((box.s + box.n) / 2) * Math.PI) / 180) };
}

export function toScene(frame: SceneFrame, lon: number, lat: number): { x: number; z: number } {
  return { x: (lon - frame.lon0) * frame.cos * UNITS_PER_DEGREE, z: -(lat - frame.lat0) * UNITS_PER_DEGREE };
}

export function fromScene(frame: SceneFrame, x: number, z: number): { lon: number; lat: number } {
  return { lon: frame.lon0 + x / (frame.cos * UNITS_PER_DEGREE), lat: frame.lat0 - z / UNITS_PER_DEGREE };
}
