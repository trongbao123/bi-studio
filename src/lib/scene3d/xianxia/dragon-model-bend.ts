import type { Frames } from "@/lib/scene3d/xianxia/dragon-shape";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";

const VEC3_STRIDE = 3;
const TEXEL_STRIDE = 4;

/** Thứ tự hàng của bảng xương sống: mỗi hàng là một nút một texel RGBA. */
export const SPINE_ROW = { position: 0, up: 1, side: 2 } as const;
const ROW_COUNT = 3;

/** Bảng xương sống cho shader: `width` nút × 3 hàng RGBA float; chỉ `count` nút đầu hợp lệ, cách nhau `spacing` đơn vị thế giới. */
export type SpineTable = { data: Float32Array; width: number; count: number; spacing: number };

export type SpineLayout = { count: number; spacing: number };

/** Dựng bảng trống chứa tối đa `width` nút. */
export function createSpineTable(width: number): SpineTable {
  return { data: new Float32Array(width * ROW_COUNT * TEXEL_STRIDE), width, count: width, spacing: 1 };
}

/** Ghi `layout.count` nút đầu của xương sống và khung vào bảng; không cấp phát. */
export function writeSpineTable(table: SpineTable, spine: Float64Array, frames: Frames, layout: SpineLayout): void {
  table.count = layout.count;
  table.spacing = layout.spacing;
  for (let node = 0; node < layout.count; node++) {
    for (let axis = 0; axis < VEC3_STRIDE; axis++) {
      table.data[texelOf(table, SPINE_ROW.position, node) + axis] = spine[VEC3_STRIDE * node + axis];
      table.data[texelOf(table, SPINE_ROW.up, node) + axis] = frames.up[VEC3_STRIDE * node + axis];
      table.data[texelOf(table, SPINE_ROW.side, node) + axis] = frames.side[VEC3_STRIDE * node + axis];
    }
  }
}

function texelOf(table: SpineTable, row: number, node: number): number {
  return (row * table.width + node) * TEXEL_STRIDE;
}

type TexelCursor = { row: number; lower: number; upper: number; blend: number };

function lerpTexel(table: SpineTable, at: TexelCursor, axis: number): number {
  const low = table.data[texelOf(table, at.row, at.lower) + axis];
  const high = table.data[texelOf(table, at.row, at.upper) + axis];
  return low + (high - low) * at.blend;
}

const cursor: TexelCursor = { row: 0, lower: 0, upper: 0, blend: 0 };

/**
 * Bản CPU song sinh của shader uốn thân: đỉnh toạ độ thân `(sau-đầu, ngang, lên)` → điểm thế giới
 * `spine(sau-đầu) + ngang·side + lên·up`, nội suy tuyến tính giữa hai nút kề và kẹp ở nút cuối.
 */
export function bendPoint(table: SpineTable, body: Vec3, out: Vec3): Vec3 {
  const index = Math.min(table.count - 1, Math.max(0, body[0] / table.spacing));
  cursor.lower = Math.floor(index);
  cursor.upper = Math.min(table.count - 1, cursor.lower + 1);
  cursor.blend = index - cursor.lower;
  let upLength = 0;
  let sideLength = 0;
  for (let axis = 0; axis < VEC3_STRIDE; axis++) {
    cursor.row = SPINE_ROW.up;
    upLength += lerpTexel(table, cursor, axis) ** 2;
    cursor.row = SPINE_ROW.side;
    sideLength += lerpTexel(table, cursor, axis) ** 2;
  }
  for (let axis = 0; axis < VEC3_STRIDE; axis++) {
    cursor.row = SPINE_ROW.position;
    const centre = lerpTexel(table, cursor, axis);
    cursor.row = SPINE_ROW.side;
    const side = lerpTexel(table, cursor, axis) / Math.sqrt(sideLength);
    cursor.row = SPINE_ROW.up;
    const up = lerpTexel(table, cursor, axis) / Math.sqrt(upLength);
    out[axis] = centre + body[1] * side + body[2] * up;
  }
  return out;
}
