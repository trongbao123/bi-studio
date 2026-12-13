import { describe, expect, it, vi } from "vitest";
import { releaseRenderer } from "./renderer-release";

function fakeRenderer(forceContextLoss: () => void = () => {}) {
  const calls: string[] = [];
  return {
    calls,
    renderer: {
      dispose: vi.fn(() => calls.push("dispose")),
      forceContextLoss: vi.fn(() => {
        calls.push("forceContextLoss");
        forceContextLoss();
      }),
    },
  };
}

describe("releaseRenderer", () => {
  it("giải phóng tài nguyên rồi ép nhả context WebGL", () => {
    const { renderer, calls } = fakeRenderer();
    releaseRenderer(renderer);
    expect(calls).toEqual(["dispose", "forceContextLoss"]);
  });

  it("context đã mất sẵn (forceContextLoss ném) thì không ném ra ngoài", () => {
    const { renderer } = fakeRenderer(() => {
      throw new Error("context đã mất");
    });
    expect(() => releaseRenderer(renderer)).not.toThrow();
  });
});
