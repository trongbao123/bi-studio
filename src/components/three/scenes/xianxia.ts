import type { Object3D, WebGLRenderer } from "three";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";
import type { RealmChoice } from "@/lib/scene3d/xianxia/realm";
import type { ActorLayout } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { createXianxiaWorld, type XianxiaWorld } from "@/lib/scene3d/xianxia/world";
import { createFrameClock, type FrameClock } from "../frame-clock";
import type { SceneSize } from "./shared";

/** Hợp đồng nền cho engine: mọi tier (trừ poster) chạy cùng một thế giới tu tiên. */
export type XianxiaBackdrop = {
  init(renderer: WebGLRenderer, size: SceneSize): void;
  /** `nowMs` là giờ rAF; thế giới nhận thời gian tuyệt đối đã kẹp bước. */
  frame(nowMs: number): void;
  resize(size: SceneSize): void;
  /** Đổi chất lượng cùng DPR một lượt: setPixelRatio → setQuality → resize để hậu kỳ khớp DPR mới. */
  applyRequality(quality: RenderQuality, pixelRatio: number, size: SceneSize): void;
  /** Gọi và quên: lỗi dựng cõi đi qua `onFailed`, không bao giờ ném. */
  setRealm(choice: RealmChoice): void;
  setQuality(quality: RenderQuality): void;
  isBusy(): boolean;
  dispose(): void;
};

export type XianxiaBackdropOptions = {
  quality: RenderQuality;
  /** World không dựng nổi cõi: engine phải rơi về poster. */
  onFailed: () => void;
  log?: (message: string) => void;
  /** GLB rồng đã nạp; bỏ trống thì world dùng rồng thủ tục. */
  dragonModel?: Object3D;
  worldFactory?: typeof createXianxiaWorld;
};

const actorLayoutFor = (size: SceneSize): ActorLayout => (size.height > size.width ? "web-portrait" : "web");

const REALM_FAILED_MESSAGE = "[ui3d] dựng cõi lỗi";

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Cầu nối engine ↔ world: giữ đồng hồ kẹp bước, chuyển lỗi bất đồng bộ của world thành log + onFailed. */
export function createXianxiaBackdrop(opts: XianxiaBackdropOptions): XianxiaBackdrop {
  const log = opts.log ?? ((message: string) => console.error(message));
  const worldFactory = opts.worldFactory ?? createXianxiaWorld;
  const clock: FrameClock = createFrameClock();
  let world: XianxiaWorld | null = null;
  let activeRenderer: WebGLRenderer | null = null;
  let reported = false;

  const reportFailure = (detail: string): void => {
    if (reported) return;
    reported = true;
    log(`${REALM_FAILED_MESSAGE}: ${detail}`);
    opts.onFailed();
  };

  return {
    init(renderer, size) {
      activeRenderer = renderer;
      world = worldFactory({
        renderer,
        size,
        quality: opts.quality,
        dragonModel: opts.dragonModel,
        actorLayout: actorLayoutFor(size),
        onError: (error) => log(`[ui3d] ${describeError(error)}`),
      });
    },
    frame(nowMs) {
      world?.renderAt(clock.advance(nowMs));
    },
    resize(size) {
      world?.resize(size);
    },
    applyRequality(quality, pixelRatio, size) {
      if (!world || !activeRenderer) return;
      activeRenderer.setPixelRatio(pixelRatio);
      world.setQuality(quality);
      world.resize(size);
    },
    setRealm(choice) {
      void world?.setRealm(choice).then(
        (result) => {
          if (result === "failed") reportFailure(choice.realm);
        },
        (error: unknown) => reportFailure(describeError(error)),
      );
    },
    setQuality(quality) {
      world?.setQuality(quality);
    },
    isBusy: () => world?.isBusy() ?? false,
    dispose() {
      world?.dispose();
      world = null;
      activeRenderer = null;
    },
  };
}
