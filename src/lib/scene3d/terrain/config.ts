// Hợp đồng dữ liệu cảnh địa hình 3D: đúng schema config.json mà pipeline/scene-terrain.ts ghi (Kaggle và three.js dùng chung).

export type TerrainCameraMode = "hold" | "push" | "pan";

/** Khung địa lý (độ): tây, đông, nam, bắc. */
export type TerrainBox = { w: number; e: number; s: number; n: number };

export type TerrainRoutePoint = { name: string; lat: number; lon: number; battle: boolean };

export type TerrainConfig = {
  bbox: TerrainBox;
  overview?: boolean;
  /** Kích thước texture.png (bản đồ phẳng phủ đúng khung `bbox`). */
  textureW: number;
  textureH: number;
  route: TerrainRoutePoint[];
  seconds: number;
  fps: number;
  camera: TerrainCameraMode;
  title: string;
};

/** Số khung của cảnh: round(giây × fps), tối thiểu 1. */
export function frameCount({ seconds, fps }: Pick<TerrainConfig, "seconds" | "fps">): number {
  return Math.max(1, Math.round(seconds * fps));
}
