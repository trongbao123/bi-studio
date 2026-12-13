import { describe, expect, it, vi } from "vitest";
import type { WebGLRenderer } from "three";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";
import type { RealmChoice } from "@/lib/scene3d/xianxia/realm";
import type { RealmSwitch, XianxiaWorld, XianxiaWorldOptions } from "@/lib/scene3d/xianxia/world";
import { createXianxiaBackdrop } from "./xianxia";

const QUALITY_HIGH: RenderQuality = { postFx: true, particleDensity: 1, bloomScale: 0.5, actorDetail: 1 };
const QUALITY_LOW: RenderQuality = { postFx: false, particleDensity: 0.5, bloomScale: 0, actorDetail: 0.5 };
const SIZE = { width: 1920, height: 1080 };
const CHOICE: RealmChoice = { realm: "day-bien", still: true };

type Harness = {
  calls: string[];
  world: XianxiaWorld;
  worldOptions: () => XianxiaWorldOptions;
  setRealmResult: (result: Promise<RealmSwitch>) => void;
  renderer: WebGLRenderer;
  log: ReturnType<typeof vi.fn>;
  onFailed: ReturnType<typeof vi.fn>;
  backdrop: ReturnType<typeof createXianxiaBackdrop>;
};

function setup(): Harness {
  const calls: string[] = [];
  let received: XianxiaWorldOptions | null = null;
  let realmResult: Promise<RealmSwitch> = Promise.resolve("applied");
  const world: XianxiaWorld = {
    setRealm: vi.fn((choice: RealmChoice) => {
      calls.push(`setRealm:${JSON.stringify(choice)}`);
      return realmResult;
    }),
    renderAt: vi.fn((t: number) => void calls.push(`renderAt:${t}`)),
    setQuality: vi.fn((q: RenderQuality) => void calls.push(`setQuality:${q.postFx}`)),
    resize: vi.fn((s: { width: number; height: number }) => void calls.push(`resize:${s.width}x${s.height}`)),
    isBusy: vi.fn(() => true),
    dispose: vi.fn(() => void calls.push("dispose")),
  };
  const renderer = { setPixelRatio: vi.fn((r: number) => void calls.push(`setPixelRatio:${r}`)) } as unknown as WebGLRenderer;
  const log = vi.fn();
  const onFailed = vi.fn();
  const backdrop = createXianxiaBackdrop({
    quality: QUALITY_HIGH,
    onFailed,
    log,
    worldFactory: (options) => {
      received = options;
      return world;
    },
  });
  backdrop.init(renderer, SIZE);
  return {
    calls,
    world,
    worldOptions: () => received as XianxiaWorldOptions,
    setRealmResult: (result) => void (realmResult = result),
    renderer,
    log,
    onFailed,
    backdrop,
  };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("createXianxiaBackdrop", () => {
  it("init dựng world với renderer, size, quality đã cho", () => {
    const h = setup();
    expect(h.worldOptions()).toMatchObject({ renderer: h.renderer, size: SIZE, quality: QUALITY_HIGH });
  });

  it("nền trang dựng world với bố cục đường bay web (tránh cột nội dung)", () => {
    expect(setup().worldOptions().actorLayout).toBe("web");
  });

  it("màn dọc (điện thoại) dựng world với bố cục đường bay web-portrait để tránh tiêu đề trang", () => {
    const calls: XianxiaWorldOptions[] = [];
    const backdrop = createXianxiaBackdrop({
      quality: QUALITY_HIGH,
      onFailed: vi.fn(),
      worldFactory: (options) => {
        calls.push(options);
        return { setRealm: vi.fn(), renderAt: vi.fn(), setQuality: vi.fn(), resize: vi.fn(), isBusy: vi.fn(), dispose: vi.fn() } as unknown as XianxiaWorld;
      },
    });
    backdrop.init({ setPixelRatio: vi.fn() } as unknown as WebGLRenderer, { width: 390, height: 844 });
    expect(calls[0].actorLayout).toBe("web-portrait");
  });

  it("frame kẹp bước 0.1 s ở web, world nhận thời gian tuyệt đối", () => {
    const h = setup();
    h.backdrop.frame(0);
    h.backdrop.frame(600_000);
    expect(h.calls.filter((c) => c.startsWith("renderAt"))).toEqual(["renderAt:0", "renderAt:0.1"]);
  });

  it("setRealm chuyển nguyên choice sang world", () => {
    const h = setup();
    h.backdrop.setRealm(CHOICE);
    expect(h.world.setRealm).toHaveBeenCalledWith(CHOICE);
  });

  it("world trả failed: không ném, log đúng 1 lần, onFailed đúng 1 lần", async () => {
    const h = setup();
    h.setRealmResult(Promise.resolve("failed"));
    expect(() => h.backdrop.setRealm(CHOICE)).not.toThrow();
    await flush();
    expect(h.log).toHaveBeenCalledTimes(1);
    expect(h.log.mock.calls[0][0]).toContain("dựng cõi lỗi");
    expect(h.onFailed).toHaveBeenCalledTimes(1);
  });

  it.each<RealmSwitch>(["applied", "superseded"])("world trả %s: không gọi onFailed", async (result) => {
    const h = setup();
    h.setRealmResult(Promise.resolve(result));
    h.backdrop.setRealm(CHOICE);
    await flush();
    expect(h.onFailed).not.toHaveBeenCalled();
    expect(h.log).not.toHaveBeenCalled();
  });

  it("applyRequality gọi setPixelRatio → setQuality → resize đúng thứ tự", () => {
    const h = setup();
    h.calls.length = 0;
    h.backdrop.applyRequality(QUALITY_LOW, 1.5, SIZE);
    expect(h.calls).toEqual(["setPixelRatio:1.5", "setQuality:false", "resize:1920x1080"]);
  });

  it("onError của world chuyển sang log", () => {
    const h = setup();
    h.worldOptions().onError?.(new Error("hỏng shader"));
    expect(h.log).toHaveBeenCalledTimes(1);
    expect(h.log.mock.calls[0][0]).toContain("hỏng shader");
  });

  it("setQuality, resize, isBusy chuyển thẳng sang world", () => {
    const h = setup();
    h.backdrop.setQuality(QUALITY_LOW);
    h.backdrop.resize({ width: 800, height: 600 });
    expect(h.world.setQuality).toHaveBeenCalledWith(QUALITY_LOW);
    expect(h.world.resize).toHaveBeenCalledWith({ width: 800, height: 600 });
    expect(h.backdrop.isBusy()).toBe(true);
  });

  it("dispose gọi world.dispose đúng 1 lần", () => {
    const h = setup();
    h.backdrop.dispose();
    h.backdrop.dispose();
    expect(h.world.dispose).toHaveBeenCalledTimes(1);
  });
});
