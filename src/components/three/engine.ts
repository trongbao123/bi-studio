import { WebGLRenderer, type Object3D } from "three";
import { DRAGON_MODEL_URL, loadDragonModel } from "@/lib/scene3d/xianxia/dragon-model";
import type { RealmChoice } from "@/lib/scene3d/xianxia/realm";
import type { BackdropDebug } from "./debug-flags";
import { dragonLoadTimeoutMs, loadDragonModelWithin } from "./dragon-load";
import { watchPixelRatio } from "./dpr-watch";
import { createHudReporter, type HudReporter } from "./engine-hud";
import { createEnginePolicy, startupPlan, type EnginePolicy, type PolicyEffect } from "./engine-policy";
import { releaseRenderer } from "./renderer-release";
import { createXianxiaBackdrop, type XianxiaBackdrop } from "./scenes/xianxia";
import type { SceneSize } from "./scenes/shared";
import type { QualityProfile } from "./tier";

export interface EngineOptions {
  canvas: HTMLCanvasElement;
  profile: QualityProfile;
  debug: BackdropDebug;
  /** Engine không chạy được nữa (mất context / hạ hết bậc / world dựng cõi lỗi): UI quay về poster CSS. */
  onPoster: () => void;
}

export interface Engine {
  setRealm(choice: RealmChoice): void;
  dispose(): void;
}

/** Ngừng vẽ nền khi đang cuộn, chạy lại sau chừng này ms không cuộn: dành trọn khung hình cho compositor. */
const SCROLL_IDLE_MS = 180;
const NO_OP_ENGINE: Engine = { setRealm() {}, dispose() {} };

/** Một renderer cho mỗi lần canvas gắn vào trang: chuyển route chỉ đổi cõi; rời trang có nền thì dispose và trả renderer, quay lại thì dựng engine mới. */
export async function createEngine(options: EngineOptions): Promise<Engine> {
  const policy = createEnginePolicy({ initial: options.profile, debug: options.debug });
  const plan = startupPlan(policy);
  if (plan.profile.tier === "poster") {
    options.onPoster();
    return NO_OP_ENGINE;
  }
  const dragonModel = await loadDragonModelWithin({
    load: () => loadDragonModel(DRAGON_MODEL_URL),
    timeoutMs: dragonLoadTimeoutMs(plan.profile.tier),
    log: (message) => console.error(message),
  });
  let renderer: WebGLRenderer | undefined;
  try {
    renderer = new WebGLRenderer({ canvas: options.canvas, ...plan.renderer });
    return new BackdropEngine(renderer, policy, dragonModel, options);
  } catch {
    if (renderer) releaseRenderer(renderer);
    options.onPoster();
    return NO_OP_ENGINE;
  }
}

class BackdropEngine implements Engine {
  private readonly backdrop: XianxiaBackdrop;
  private readonly hud: HudReporter | null;
  private readonly resizeObserver: ResizeObserver;
  private readonly stopWatchingPixelRatio: () => void;
  private size: SceneSize = { width: 1, height: 1 };
  private rafId = 0;
  private resizeRaf = 0;
  private disposed = false;
  private fellBack = false;
  private scrolling = false;
  private scrollIdleTimer = 0;

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly policy: EnginePolicy,
    dragonModel: Object3D | undefined,
    private readonly options: EngineOptions,
  ) {
    this.backdrop = createXianxiaBackdrop({
      quality: startupPlan(policy).quality,
      onFailed: this.goPoster,
      dragonModel,
      log: (message) => console.warn(message),
    });
    this.applySize();
    this.backdrop.init(renderer, this.size);
    this.hud = options.debug.hud
      ? createHudReporter({ renderer, tier: () => this.policy.profile().tier, pixelRatio: () => renderer.getPixelRatio() })
      : null;
    this.resizeObserver = new ResizeObserver(this.scheduleResize);
    this.resizeObserver.observe(options.canvas);
    this.stopWatchingPixelRatio = watchPixelRatio(this.scheduleResize, {
      matchMedia: (query) => window.matchMedia(query),
      devicePixelRatio: () => window.devicePixelRatio || 1,
    });
    document.addEventListener("visibilitychange", this.onVisibility);
    window.addEventListener("scroll", this.onScroll, { passive: true, capture: true });
    options.canvas.addEventListener("webglcontextlost", this.onContextLost);
    this.startLoop();
  }

  setRealm(choice: RealmChoice): void {
    if (this.disposed) return;
    this.backdrop.setRealm(choice);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();
    if (this.resizeRaf) cancelAnimationFrame(this.resizeRaf);
    this.resizeObserver.disconnect();
    this.stopWatchingPixelRatio();
    document.removeEventListener("visibilitychange", this.onVisibility);
    window.removeEventListener("scroll", this.onScroll, { capture: true });
    window.clearTimeout(this.scrollIdleTimer);
    this.options.canvas.removeEventListener("webglcontextlost", this.onContextLost);
    this.hud?.dispose();
    this.backdrop.dispose();
    releaseRenderer(this.renderer);
  }

  private pixelRatioFor(dprCap: number): number {
    return Math.min(window.devicePixelRatio || 1, dprCap);
  }

  /** Đo lại canvas, đặt DPR theo trần của bậc hiện tại rồi báo world. */
  private applySize(): void {
    const { canvas } = this.options;
    this.size = {
      width: Math.max(canvas.clientWidth || window.innerWidth, 1),
      height: Math.max(canvas.clientHeight || window.innerHeight, 1),
    };
    this.renderer.setPixelRatio(this.pixelRatioFor(this.policy.profile().dprCap));
    this.renderer.setSize(this.size.width, this.size.height, false);
  }

  private startLoop(): void {
    if (this.rafId || this.disposed || this.fellBack || document.hidden || this.scrolling) return;
    this.policy.resume();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private stopLoop(): void {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  private readonly goPoster = (): void => {
    if (this.disposed || this.fellBack) return;
    this.fellBack = true;
    this.stopLoop();
    this.options.onPoster();
  };

  private applyEffect(effect: PolicyEffect): void {
    if (effect.kind === "poster") this.goPoster();
    if (effect.kind === "requality") this.backdrop.applyRequality(effect.quality, this.pixelRatioFor(effect.dprCap), this.size);
  }

  private readonly tick = (nowMs: number): void => {
    this.rafId = requestAnimationFrame(this.tick);
    const busy = this.backdrop.isBusy();
    this.hud?.markBusy(busy);
    const decision = this.policy.tick(nowMs, busy);
    this.applyEffect(decision.effect);
    if (decision.render) {
      this.hud?.beginFrame();
      this.backdrop.frame(nowMs);
    }
    this.hud?.tick(nowMs, decision.render);
  };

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

  private readonly onContextLost = (e: Event): void => {
    e.preventDefault();
    this.goPoster();
  };

  private readonly scheduleResize = (): void => {
    if (this.resizeRaf) return;
    this.resizeRaf = requestAnimationFrame(() => {
      this.resizeRaf = 0;
      if (this.disposed) return;
      this.applySize();
      this.backdrop.resize(this.size);
    });
  };
}
