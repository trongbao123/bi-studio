import type { Camera, Scene, WebGLRenderer } from "three";
import { postChainPlan, type PostChain, type PostChainFactory, type PostChainPlan } from "@/lib/scene3d/xianxia/post-fx";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";

export type PostSize = { width: number; height: number };

export type PostController = {
  render(scene: Scene, camera: Camera): void;
  /** Đặt chất lượng đã áp; dựng lại chuỗi khi kế hoạch hậu kỳ đổi (bật/tắt, bloomScale, SMAA). */
  setQuality(quality: RenderQuality): void;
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
  const build = (): PostChain | null => (plan.bloomScale === null ? null : factory(renderer, plan, size));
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
