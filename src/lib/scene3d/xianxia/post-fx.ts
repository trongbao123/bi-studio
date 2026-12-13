import { Vector2, type Camera, type Scene, type WebGLRenderer } from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import type { Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { createGradePass } from "@/lib/scene3d/xianxia/grade";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";

/** Từ tỉ lệ điểm ảnh này trở lên, độ phân giải đã đủ mịn nên bỏ SMAA (3 pass toàn khung). */
export const SMAA_MAX_PIXEL_RATIO = 1.5;

/** Bloom chỉ bắt phần phát sáng (mắt, râu, viền vảy): ngưỡng nằm trên mức sáng tối đa của thân rồng. */
export const BLOOM_SETTINGS = { strength: 0.36, radius: 0.6, threshold: 0.92 } as const;

export type PostChainPlan = { bloomScale: number | null; smaa: boolean };

/** Quyết định chuỗi hậu kỳ cho một bậc chất lượng và tỉ lệ điểm ảnh; `postFx` tắt thì vẽ thẳng. */
export function postChainPlan(q: RenderQuality, pixelRatio: number): PostChainPlan {
  if (!q.postFx) return { bloomScale: null, smaa: false };
  return { bloomScale: q.bloomScale, smaa: pixelRatio < SMAA_MAX_PIXEL_RATIO };
}

/** Từ ngưỡng bloomScale này trở lên mới chạy pass chỉnh màu; bậc chất lượng thấp (hoặc `postFx` tắt, vẽ thẳng) bỏ pass toàn khung này. */
export const GRADE_MIN_BLOOM_SCALE = 0.35;

export type PostPassName = "render" | "bloom" | "grade" | "smaa" | "output";

/** Thứ tự pass của chuỗi hậu kỳ cho một kế hoạch có bloom. */
export function postPassOrder(plan: PostChainPlan): PostPassName[] {
  const grade: PostPassName[] = plan.bloomScale !== null && plan.bloomScale >= GRADE_MIN_BLOOM_SCALE ? ["grade"] : [];
  const smaa: PostPassName[] = plan.smaa ? ["smaa"] : [];
  return ["render", "bloom", ...grade, ...smaa, "output"];
}

/** Huỷ từng pass (`EffectComposer.dispose` chỉ huỷ render target của nó, không huỷ pass). */
export function disposePasses(passes: readonly { dispose?: () => void }[]): void {
  for (const pass of passes) pass.dispose?.();
}

export type PostChain = {
  render(scene: Scene, camera: Camera): void;
  setSize(width: number, height: number, pixelRatio: number): void;
  dispose(): void;
};

export type PostChainFactory = (renderer: WebGLRenderer, plan: PostChainPlan, size: { width: number; height: number }) => PostChain;

function createDirectChain(renderer: WebGLRenderer): PostChain {
  return {
    render: (scene, camera) => renderer.render(scene, camera),
    setSize: () => {},
    dispose: () => {},
  };
}

/**
 * Chuỗi RenderPass → UnrealBloomPass → chỉnh màu → [SMAAPass] → OutputPass (ACES + sRGB).
 *
 * @remarks `EffectComposer.setSize` đặt bloom về độ phân giải đầy đủ nên `setSize` hạ lại theo `bloomScale`.
 */
export const createPostChain: PostChainFactory = (renderer, plan, size) => {
  if (plan.bloomScale === null) return createDirectChain(renderer);
  const bloomScale = plan.bloomScale;
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(null as unknown as Scene, null as unknown as Camera);
  const bloomPass = new UnrealBloomPass(new Vector2(size.width, size.height), BLOOM_SETTINGS.strength, BLOOM_SETTINGS.radius, BLOOM_SETTINGS.threshold);
  const passes: Record<PostPassName, () => Pass> = {
    render: () => renderPass,
    bloom: () => bloomPass,
    grade: createGradePass,
    smaa: () => new SMAAPass(),
    output: () => new OutputPass(),
  };
  const built = postPassOrder(plan).map((name) => passes[name]());
  built.forEach((pass) => composer.addPass(pass));

  const chain: PostChain = {
    render(scene, camera) {
      renderPass.scene = scene;
      renderPass.camera = camera;
      composer.render();
    },
    setSize(width, height, pixelRatio) {
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
      bloomPass.setSize(Math.round(width * pixelRatio * bloomScale), Math.round(height * pixelRatio * bloomScale));
    },
    dispose() {
      disposePasses(built);
      composer.dispose();
    },
  };
  chain.setSize(size.width, size.height, renderer.getPixelRatio());
  return chain;
};
