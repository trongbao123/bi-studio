import type { Camera, Object3D, Scene, WebGLRenderer } from "three";
import { postChainPlan, type PostChain, type PostChainFactory, type PostChainPlan } from "@/lib/scene3d/xianxia/post-fx";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";
import type { PostLook } from "@/lib/scene3d/xianxia/realms/realm-look";

export type PostSize = { width: number; height: number };

export type PostController = {
  render(scene: Scene, camera: Camera): void;
  /** Đặt chất lượng đã áp; dựng lại chuỗi khi kế hoạch hậu kỳ đổi (bật/tắt, bloomScale, SMAA). */
  setQuality(quality: RenderQuality): void;
  /** Giữ look để chuỗi dựng lại sau này nhận ngay; áp vào chuỗi hiện có. */
  setLook(look: PostLook): void;
  /** Giữ giây tuyệt đối hiện tại cho sóng nhiệt, cùng cách với `setLook`. */
  setTime(tSec: number): void;
  /**
   * Biên dịch trước shader của `object` đúng biến thể sẽ dùng: bind render target của chuỗi hậu kỳ (tuyến tính, chưa tone mapping) hoặc màn hình khi vẽ thẳng,
   * gọi `renderer.compileAsync`, rồi trả lại render target cũ ngay sau phần biên dịch đồng bộ.
   */
  compileAsync(object: Object3D, camera: Camera, targetScene: Scene): Promise<unknown>;
  /** Đọc lại tỉ lệ điểm ảnh của renderer, lập lại kế hoạch và đặt kích thước chuỗi. */
  resize(size: PostSize): void;
  dispose(): void;
};

export type PostControllerOptions = { renderer: WebGLRenderer; factory: PostChainFactory; size: PostSize; quality: RenderQuality };

const samePlan = (a: PostChainPlan, b: PostChainPlan): boolean => a.bloomScale === b.bloomScale && a.smaa === b.smaa;

/** Giữ chuỗi hậu kỳ khớp với chất lượng và tỉ lệ điểm ảnh hiện tại; kế hoạch không bloom thì vẽ thẳng, không dựng chuỗi. */
export function createPostController(opts: PostControllerOptions): PostController {
  const { renderer, factory } = opts;
  let size = opts.size;
  let quality = opts.quality;
  let plan = postChainPlan(quality, renderer.getPixelRatio());
  let look: PostLook | null = null;
  let timeSec = 0;
  const build = (): PostChain | null => {
    if (plan.bloomScale === null) return null;
    const built = factory(renderer, plan, size);
    if (look) built.setLook(look);
    built.setTime(timeSec);
    return built;
  };
  let chain = build();

  function replan(): void {
    const next = postChainPlan(quality, renderer.getPixelRatio());
    if (samePlan(plan, next)) return;
    chain?.dispose();
    plan = next;
    chain = build();
  }

  return {
    render(scene, camera) {
      if (chain) chain.render(scene, camera);
      else renderer.render(scene, camera);
    },
    setLook(next) {
      look = next;
      chain?.setLook(next);
    },
    setTime(tSec) {
      timeSec = tSec;
      chain?.setTime(tSec);
    },
    compileAsync(object, camera, targetScene) {
      const previousTarget = renderer.getRenderTarget();
      renderer.setRenderTarget(chain?.sceneTarget() ?? null);
      try {
        return renderer.compileAsync(object, camera, targetScene);
      } finally {
        renderer.setRenderTarget(previousTarget);
      }
    },
    setQuality(next) {
      quality = next;
      replan();
    },
    resize(next) {
      size = next;
      replan();
      chain?.setSize(size.width, size.height, renderer.getPixelRatio());
    },
    dispose() {
      chain?.dispose();
      chain = null;
    },
  };
}
