import type { WebGLRenderer } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createHudReporter } from "./engine-hud";

function stubDocument(): { dataset: Record<string, string> } {
  const root = { dataset: {} as Record<string, string> };
  const element = { setAttribute: vi.fn(), style: { cssText: "" }, textContent: "", remove: vi.fn() };
  vi.stubGlobal("document", { createElement: () => element, body: { appendChild: vi.fn() }, documentElement: root });
  return root;
}

const FAKE_RENDERER = { info: { autoReset: true, reset: vi.fn() }, getContext: () => ({ getExtension: () => null }) } as unknown as WebGLRenderer;

describe("createHudReporter", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("markBusy ghi data-ui3d-busy theo trạng thái bận", () => {
    const root = stubDocument();
    const hud = createHudReporter({ renderer: FAKE_RENDERER, tier: () => "cinematic", pixelRatio: () => 2 });
    hud.markBusy(true);
    expect(root.dataset.ui3dBusy).toBe("1");
    hud.markBusy(false);
    expect(root.dataset.ui3dBusy).toBe("0");
  });

  it("dispose xoá data-ui3d-busy để cờ không kẹt ở 1", () => {
    const root = stubDocument();
    const hud = createHudReporter({ renderer: FAKE_RENDERER, tier: () => "cinematic", pixelRatio: () => 2 });
    hud.markBusy(true);
    hud.dispose();
    expect(root.dataset.ui3dBusy).toBeUndefined();
  });
});
