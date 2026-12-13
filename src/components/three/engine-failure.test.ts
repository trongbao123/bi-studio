import { describe, expect, it, vi } from "vitest";
import { parseBackdropDebug } from "./debug-flags";
import { createEngine } from "./engine";
import { profileForTier } from "./tier";

const renders = vi.hoisted(() => ({ dispose: vi.fn(), forceContextLoss: vi.fn() }));

vi.mock("three", async (importOriginal) => ({
  ...(await importOriginal<typeof import("three")>()),
  WebGLRenderer: class {
    dispose = renders.dispose;
    forceContextLoss = renders.forceContextLoss;
  },
}));
vi.mock("@/lib/scene3d/xianxia/dragon-model", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/scene3d/xianxia/dragon-model")>()),
  loadDragonModel: vi.fn(async () => {
    throw new Error("không có GLB");
  }),
}));
vi.mock("./scenes/xianxia", () => ({
  createXianxiaBackdrop: () => {
    throw new Error("dựng nền hỏng");
  },
}));

describe("createEngine khi BackdropEngine ném lúc dựng", () => {
  it("nhả renderer và context WebGL, báo poster, không ném ra ngoài", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onPoster = vi.fn();
    const engine = await createEngine({ canvas: {} as HTMLCanvasElement, profile: profileForTier("ambient"), debug: parseBackdropDebug(""), onPoster });
    expect(onPoster).toHaveBeenCalledTimes(1);
    expect(renders.dispose).toHaveBeenCalledTimes(1);
    expect(renders.forceContextLoss).toHaveBeenCalledTimes(1);
    expect(() => engine.dispose()).not.toThrow();
  });
});
