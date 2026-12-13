import type { Tier } from "./tier";

/** Cờ gỡ lỗi nền 3D đọc từ query string. */
export type BackdropDebug = { hud: boolean; governor: boolean; forceTier: Tier | null };

/** Số liệu hiển thị trên HUD fps. */
export type HudStats = { fps: number; avgMs: number; tier: Tier; gpu: string; dpr: number };

const FORCEABLE_TIERS: readonly string[] = ["cinematic", "hero", "ambient"];
const HUD_SEPARATOR = " · ";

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

/** Dòng HUD: `cinematic · 59.8 fps · 16.7 ms · DPR 2 · <gpu>`. */
export function formatHud(stats: HudStats): string {
  return [stats.tier, `${stats.fps.toFixed(1)} fps`, `${stats.avgMs.toFixed(1)} ms`, `DPR ${stats.dpr}`, stats.gpu].join(HUD_SEPARATOR);
}
