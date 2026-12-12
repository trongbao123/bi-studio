import { WebGLRenderer } from "three";
import type { RouteScene } from "./route-scene";
import { createAmbientScene } from "./scenes/ambient";
import { createHeroScene } from "./scenes/hero";
import { createHeroLiteScene } from "./scenes/hero-lite";
import type { BackdropScene, Pointer, SceneSize } from "./scenes/shared";
import { downgradeProfile, needsSceneRebuild, resolveScene, type QualityProfile, type ResolvedScene } from "./tier";

export interface EngineOptions {
  canvas: HTMLCanvasElement;
  profile: QualityProfile;
  /** Engine không chạy được nữa (mất context / governor hạ hết bậc): UI quay về poster CSS. */
  onPoster: () => void;
}

export interface Engine {
  setScene(kind: RouteScene): void;
  dispose(): void;
}

const AMBIENT_SCENE_FPS = 30;
const HERO_DPR_CAP = 1.5;
const AMBIENT_DPR_CAP = 1;
const GOVERNOR_WINDOW_MS = 2000;
const GOVERNOR_MAX_AVG_MS = 20;
const STALL_MS = 250;
/** Ngừng vẽ nền khi đang cuộn, chạy lại sau chừng này ms không cuộn: dành trọn khung hình cho compositor. */
const SCROLL_IDLE_MS = 180;

const SCENE_FACTORIES: Record<"hero" | "hero-lite" | "ambient", () => BackdropScene> = {
  hero: createHeroScene,
  "hero-lite": createHeroLiteScene,
  ambient: createAmbientScene,
};

/** Một renderer duy nhất cho cả phiên; chuyển route chỉ đổi cảnh (dispose cảnh cũ). */
export function createEngine(options: EngineOptions): Engine {
  try {
    const renderer = new WebGLRenderer({ canvas: options.canvas, antialias: false, powerPreference: "low-power", alpha: true });
    return new BackdropEngine(renderer, options);
  } catch {
    options.onPoster();
    return { setScene() {}, dispose() {} };
  }
}

class BackdropEngine implements Engine {
  private profile: QualityProfile;
  private routeKind: RouteScene = "off";
  private active: ResolvedScene = "off";
  private scene: BackdropScene | null = null;
  private size: SceneSize = { width: 1, height: 1 };
  private rafId = 0;
  private resizeRaf = 0;
  private lastRenderT = 0;
  private lastRafT = 0;
  private govAcc = 0;
  private govFrames = 0;
  private disposed = false;
  private scrolling = false;
  private scrollIdleTimer = 0;
  private readonly pointer: Pointer = { x: 0, y: 0 };
  private readonly resizeObserver: ResizeObserver;

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly options: EngineOptions,
  ) {
    this.profile = options.profile;
    renderer.setClearColor(0x000000, 0);
    this.resizeObserver = new ResizeObserver(this.scheduleResize);
    document.addEventListener("visibilitychange", this.onVisibility);
    window.addEventListener("pointermove", this.onPointer, { passive: true });
    window.addEventListener("scroll", this.onScroll, { passive: true, capture: true });
    options.canvas.addEventListener("webglcontextlost", this.onContextLost);
    this.resizeObserver.observe(options.canvas);
  }

  setScene(kind: RouteScene): void {
    if (this.disposed || this.profile.tier === "poster") return;
    if (kind === this.routeKind && this.scene) return;
    this.build(kind);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();
    if (this.resizeRaf) cancelAnimationFrame(this.resizeRaf);
    this.resizeObserver.disconnect();
    document.removeEventListener("visibilitychange", this.onVisibility);
    window.removeEventListener("pointermove", this.onPointer);
    window.removeEventListener("scroll", this.onScroll, { capture: true });
    window.clearTimeout(this.scrollIdleTimer);
    this.options.canvas.removeEventListener("webglcontextlost", this.onContextLost);
    this.disposeScene();
    this.renderer.dispose();
  }

  /** Dựng lại cảnh theo route + tier hiện tại; cảnh cũ được dispose trước. */
  private build(kind: RouteScene): void {
    this.routeKind = kind;
    this.stopLoop();
    this.disposeScene();
    this.active = resolveScene(kind, this.profile.tier);
    if (this.active === "off" || this.active === "poster") {
      this.renderer.clear();
      return;
    }
    this.applySize();
    this.scene = SCENE_FACTORIES[this.active]();
    this.scene.init(this.renderer, this.size);
    this.lastRenderT = 0;
    this.startLoop();
  }

  private minInterval(): number {
    const fps = this.active === "ambient" ? Math.min(this.profile.fps, AMBIENT_SCENE_FPS) : this.profile.fps;
    return fps >= 60 ? 0 : 1000 / fps - 2;
  }

  private dprCap(): number {
    return Math.min(this.profile.dprCap, this.active === "ambient" ? AMBIENT_DPR_CAP : HERO_DPR_CAP);
  }

  private applySize(): void {
    const { canvas } = this.options;
    this.size = {
      width: Math.max(canvas.clientWidth || window.innerWidth, 1),
      height: Math.max(canvas.clientHeight || window.innerHeight, 1),
    };
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.dprCap()));
    this.renderer.setSize(this.size.width, this.size.height, false);
    this.scene?.resize(this.size);
  }

  private startLoop(): void {
    if (this.rafId || this.disposed || !this.scene || document.hidden || this.scrolling) return;
    this.resetGovernor();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private stopLoop(): void {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  private disposeScene(): void {
    this.scene?.dispose();
    this.scene = null;
  }

  private goPoster(): void {
    this.stopLoop();
    this.disposeScene();
    this.options.onPoster();
  }

  private readonly tick = (t: number): void => {
    this.rafId = requestAnimationFrame(this.tick);
    if (this.governorTrips(t)) return;
    if (!this.scene || t - this.lastRenderT < this.minInterval()) return;
    this.lastRenderT = t;
    this.scene.frame(t, this.pointer);
  };

  private resetGovernor(): void {
    this.govAcc = 0;
    this.govFrames = 0;
    this.lastRafT = 0;
  }

  /** Đo khoảng cách giữa các nhịp rAF (độc lập frame-skip). Trả true nếu đã hạ bậc. */
  private governorTrips(t: number): boolean {
    const delta = this.lastRafT ? t - this.lastRafT : 0;
    this.lastRafT = t;
    if (delta <= 0 || delta > STALL_MS) return false;
    this.govAcc += delta;
    this.govFrames += 1;
    if (this.govAcc < GOVERNOR_WINDOW_MS) return false;
    const slow = this.govAcc / this.govFrames > GOVERNOR_MAX_AVG_MS;
    this.resetGovernor();
    if (slow) this.downgrade();
    return slow;
  }

  private downgrade(): void {
    const before = this.profile;
    this.profile = downgradeProfile(before);
    if (this.profile.tier === "poster") this.goPoster();
    else if (needsSceneRebuild(before, this.profile)) this.build(this.routeKind);
  }

  private readonly onVisibility = (): void => {
    if (document.hidden) this.stopLoop();
    else this.startLoop();
  };

  /** Cuộn: dừng vòng vẽ (khung cuối giữ nguyên trên canvas) rồi chạy lại khi hết cuộn. */
  private readonly onScroll = (): void => {
    if (!this.scrolling) {
      this.scrolling = true;
      this.stopLoop();
    }
    window.clearTimeout(this.scrollIdleTimer);
    this.scrollIdleTimer = window.setTimeout(this.onScrollIdle, SCROLL_IDLE_MS);
  };

  private readonly onScrollIdle = (): void => {
    this.scrolling = false;
    this.startLoop();
  };

  private readonly onPointer = (e: PointerEvent): void => {
    this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    this.pointer.y = -((e.clientY / window.innerHeight) * 2 - 1);
  };

  private readonly onContextLost = (e: Event): void => {
    e.preventDefault();
    this.goPoster();
  };

  private readonly scheduleResize = (): void => {
    if (this.resizeRaf) return;
    this.resizeRaf = requestAnimationFrame(() => {
      this.resizeRaf = 0;
      if (!this.disposed && this.scene) this.applySize();
    });
  };
}
