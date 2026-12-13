import type { WebGLRenderer } from "three";
import { busyFlag, formatHud, readDrawStats } from "./debug-flags";
import type { Tier } from "./tier";

const HUD_INTERVAL_MS = 2000;
const MS_PER_SEC = 1000;
const UNKNOWN_GPU = "gpu không rõ";
const HUD_STYLE =
  "position:fixed;right:8px;bottom:8px;z-index:2147483647;padding:4px 8px;border-radius:6px;" +
  "font:12px/1.4 ui-monospace,monospace;color:#d6f5e6;background:rgba(5,6,10,.78);pointer-events:none;max-width:calc(100vw - 16px);text-align:right;overflow-wrap:anywhere";

export type HudReporter = {
  /** Ghi `data-ui3d-busy` trên <html> mỗi khi trạng thái bận của world đổi. */
  markBusy(busy: boolean): void;
  /** Gọi trước khi vẽ một khung: xoá số đếm của khung trước để `renderer.info` chỉ giữ khung này. */
  beginFrame(): void;
  /** Gọi mỗi nhịp rAF; `rendered` = nhịp này có vẽ khung. Mỗi 2 s ghi HUD một lần. */
  tick(nowMs: number, rendered: boolean): void;
  dispose(): void;
};

export type HudReporterOptions = {
  renderer: WebGLRenderer;
  tier: () => Tier;
  pixelRatio: () => number;
};

function readGpuName(renderer: WebGLRenderer): string {
  try {
    const gl = renderer.getContext();
    const debugRendererExtension = gl.getExtension("WEBGL_debug_renderer_info");
    if (!debugRendererExtension) return UNKNOWN_GPU;
    return String(gl.getParameter(debugRendererExtension.UNMASKED_RENDERER_WEBGL));
  } catch {
    return UNKNOWN_GPU;
  }
}

/** HUD gỡ lỗi (?fps=1): ô chữ góc phải dưới, `data-ui3d` trên <html> và `console.info` cho script chụp đọc. */
export function createHudReporter(opts: HudReporterOptions): HudReporter {
  const element = document.createElement("div");
  element.setAttribute("data-ui3d-hud", "");
  element.style.cssText = HUD_STYLE;
  document.body.appendChild(element);
  const gpu = readGpuName(opts.renderer);
  opts.renderer.info.autoReset = false;
  let windowStartMs = -1;
  let lastBusy: boolean | null = null;
  let frames = 0;

  return {
    markBusy(busy) {
      if (busy === lastBusy) return;
      lastBusy = busy;
      document.documentElement.dataset.ui3dBusy = busyFlag(busy);
    },
    beginFrame() {
      opts.renderer.info.reset();
    },
    tick(nowMs, rendered) {
      if (windowStartMs < 0) windowStartMs = nowMs;
      if (rendered) frames += 1;
      const elapsedMs = nowMs - windowStartMs;
      if (elapsedMs < HUD_INTERVAL_MS) return;
      const stats = {
        fps: (frames * MS_PER_SEC) / elapsedMs,
        avgMs: frames > 0 ? elapsedMs / frames : 0,
        tier: opts.tier(),
        gpu,
        dpr: opts.pixelRatio(),
        draw: readDrawStats(opts.renderer.info),
      };
      element.textContent = formatHud(stats);
      document.documentElement.dataset.ui3d = JSON.stringify(stats);
      console.info("[ui3d]", stats);
      windowStartMs = nowMs;
      frames = 0;
    },
    dispose() {
      opts.renderer.info.autoReset = true;
      delete document.documentElement.dataset.ui3dBusy;
      element.remove();
    },
  };
}
