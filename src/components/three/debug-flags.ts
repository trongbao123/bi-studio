import type { Tier } from "./tier";

/** Cờ gỡ lỗi nền 3D đọc từ query string. */
export type BackdropDebug = { hud: boolean; governor: boolean; forceTier: Tier | null };

/** Số đếm lệnh vẽ và bộ nhớ GPU của một khung. */
export type DrawStats = { calls: number; triangles: number; geometries: number; textures: number; programs: number };

/** Phần của `WebGLRenderer.info` mà HUD đọc. */
export type RendererInfoLike = { render: { calls: number; triangles: number }; memory: { geometries: number; textures: number }; programs: readonly unknown[] | null };

/** Số liệu hiển thị trên HUD fps; `draw` null khi không đếm lệnh vẽ. */
export type HudStats = { fps: number; avgMs: number; tier: Tier; gpu: string; dpr: number; draw: DrawStats | null };

const FORCEABLE_TIERS: readonly string[] = ["cinematic", "hero", "ambient"];
const HUD_SEPARATOR = " · ";
const TRIANGLES_PER_THOUSAND = 1000;

function isForceableTier(value: string | null): value is Tier {
  return value !== null && FORCEABLE_TIERS.includes(value);
}

/** Đọc `?fps=1`, `?quality=cinematic|hero|ambient` (ép tier, tắt governor), `?governor=off`; giá trị lạ bị bỏ qua. */
export function parseBackdropDebug(search: string): BackdropDebug {
  const params = new URLSearchParams(search);
  const quality = params.get("quality");
  const forceTier = isForceableTier(quality) ? quality : null;
  const governorOff = params.get("governor") === "off" || forceTier !== null;
  return { hud: params.get("fps") === "1", governor: !governorOff, forceTier };
}

/** Giá trị `data-ui3d-busy` trên <html>: "1" khi world đang bay hoặc biên dịch cõi, "0" khi rảnh (script đo chờ về "0" để biết chuyển cảnh xong). */
export function busyFlag(busy: boolean): "0" | "1" {
  return busy ? "1" : "0";
}

/** Chụp số đếm lệnh vẽ, hình học, texture, program từ `renderer.info`. */
export function readDrawStats(info: RendererInfoLike): DrawStats {
  return { calls: info.render.calls, triangles: info.render.triangles, geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs?.length ?? 0 };
}

function formatDraw(draw: DrawStats): string {
  const thousands = Math.round(draw.triangles / TRIANGLES_PER_THOUSAND);
  return [`${draw.calls} lệnh vẽ`, `${thousands} nghìn tam giác`, `g/t/p ${draw.geometries}/${draw.textures}/${draw.programs}`].join(HUD_SEPARATOR);
}

/** Dòng HUD: `cinematic · 59.8 fps · 16.7 ms · DPR 2 · <gpu>`, nối ` · <n> lệnh vẽ · <k> nghìn tam giác · g/t/p <g>/<t>/<p>` khi có `draw`. */
export function formatHud(stats: HudStats): string {
  const parts = [stats.tier, `${stats.fps.toFixed(1)} fps`, `${stats.avgMs.toFixed(1)} ms`, `DPR ${stats.dpr}`, stats.gpu];
  if (stats.draw) parts.push(formatDraw(stats.draw));
  return parts.join(HUD_SEPARATOR);
}
