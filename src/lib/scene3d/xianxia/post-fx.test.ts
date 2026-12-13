import type { WebGLRenderer } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPostChain, postChainPlan, SMAA_MAX_PIXEL_RATIO } from "@/lib/scene3d/xianxia/post-fx";
import { FILM_QUALITY } from "@/lib/scene3d/xianxia/quality";
import type { PostLook } from "@/lib/scene3d/xianxia/realms/realm-look";

const fakes = vi.hoisted(() => ({ composers: [] as Array<{ readBuffer: object; passes: unknown[] }>, blooms: [] as Array<{ strength: number }> }));

vi.mock("three/examples/jsm/postprocessing/EffectComposer.js", () => ({
  EffectComposer: class {
    readBuffer = { name: "bộ đệm đọc" };
    passes: unknown[] = [];
    constructor() {
      fakes.composers.push(this);
    }
    addPass(pass: unknown) {
      this.passes.push(pass);
    }
    render() {}
    setPixelRatio() {}
    setSize() {}
    dispose() {}
  },
}));
vi.mock("three/examples/jsm/postprocessing/RenderPass.js", () => ({ RenderPass: class {} }));
vi.mock("three/examples/jsm/postprocessing/SMAAPass.js", () => ({ SMAAPass: class { dispose() {} } }));
vi.mock("three/examples/jsm/postprocessing/OutputPass.js", () => ({ OutputPass: class { dispose() {} } }));
vi.mock("three/examples/jsm/postprocessing/UnrealBloomPass.js", () => ({
  UnrealBloomPass: class {
    strength: number;
    constructor(_size: unknown, strength: number) {
      this.strength = strength;
      fakes.blooms.push(this);
    }
    setSize() {}
    dispose() {}
  },
}));

describe("kế hoạch chuỗi hậu kỳ", () => {
  it("pixelRatio 2 giữ bloomScale của chất lượng và không bật SMAA", () => {
    expect(postChainPlan({ ...FILM_QUALITY, bloomScale: 0.5 }, 2)).toEqual({ bloomScale: 0.5, smaa: false });
  });

  it("pixelRatio 1,5 đúng ngưỡng thì không bật SMAA", () => {
    expect(SMAA_MAX_PIXEL_RATIO).toBe(1.5);
    expect(postChainPlan(FILM_QUALITY, 1.5).smaa).toBe(false);
  });

  it("pixelRatio 1 bật SMAA", () => {
    expect(postChainPlan(FILM_QUALITY, 1).smaa).toBe(true);
  });

  it("postFx tắt thì không bloom, không SMAA dù pixelRatio thấp", () => {
    expect(postChainPlan({ ...FILM_QUALITY, postFx: false }, 1)).toEqual({ bloomScale: null, smaa: false });
  });
});

const SIZE = { width: 640, height: 360 };
const LOOK: PostLook = {
  grade: { shadowTint: [0.1, 0.2, 0.3], highlightTint: [1, 0.9, 0.8], contrast: 1.2, saturation: 0.9, vignette: 0.3 },
  bloomStrength: 0.8,
  haze: 0.004,
};
const renderer = { getPixelRatio: () => 1 } as unknown as WebGLRenderer;
type GradeLike = { uniforms: { uHaze: { value: number }; uTime: { value: number }; uContrast: { value: number } } };

describe("PostChain.setLook / setTime / sceneTarget (EffectComposer giả)", () => {
  beforeEach(() => {
    fakes.composers.length = 0;
    fakes.blooms.length = 0;
  });

  it("setLook đặt độ mạnh bloom và ghi chỉnh màu + sóng nhiệt vào pass grade", () => {
    const chain = createPostChain(renderer, { bloomScale: 0.5, smaa: false }, SIZE);
    chain.setLook(LOOK);
    expect(fakes.blooms[0].strength).toBe(LOOK.bloomStrength);
    const grade = fakes.composers[0].passes.find((pass) => (pass as { uniforms?: object }).uniforms !== undefined && "uHaze" in (pass as GradeLike).uniforms) as GradeLike;
    expect(grade.uniforms.uHaze.value).toBe(LOOK.haze);
    expect(grade.uniforms.uContrast.value).toBe(LOOK.grade.contrast);
  });

  it("setTime ghi giây tuyệt đối vào pass grade", () => {
    const chain = createPostChain(renderer, { bloomScale: 0.5, smaa: false }, SIZE);
    chain.setTime(7.5);
    const grade = fakes.composers[0].passes.find((pass) => (pass as { uniforms?: object }).uniforms !== undefined && "uTime" in (pass as GradeLike).uniforms) as GradeLike;
    expect(grade.uniforms.uTime.value).toBe(7.5);
  });

  it("bậc thấp không có pass grade: setLook vẫn đặt bloom, setLook/setTime không ném", () => {
    const chain = createPostChain(renderer, { bloomScale: 0.2, smaa: false }, SIZE);
    expect(() => {
      chain.setLook(LOOK);
      chain.setTime(3);
    }).not.toThrow();
    expect(fakes.blooms[0].strength).toBe(LOOK.bloomStrength);
  });

  it("sceneTarget trả đúng bộ đệm đọc hiện tại của composer, đổi theo lần hoán đổi", () => {
    const chain = createPostChain(renderer, { bloomScale: 0.5, smaa: false }, SIZE);
    const composer = fakes.composers[0];
    expect(chain.sceneTarget()).toBe(composer.readBuffer);
    composer.readBuffer = { name: "bộ đệm khác" };
    expect(chain.sceneTarget()).toBe(composer.readBuffer);
  });

  it("chuỗi vẽ thẳng (không bloom): sceneTarget null, setLook/setTime là no-op", () => {
    const chain = createPostChain(renderer, { bloomScale: null, smaa: false }, SIZE);
    expect(chain.sceneTarget()).toBeNull();
    expect(() => {
      chain.setLook(LOOK);
      chain.setTime(1);
    }).not.toThrow();
  });
});
