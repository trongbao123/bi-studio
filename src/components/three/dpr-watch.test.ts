import { describe, expect, it } from "vitest";
import { watchPixelRatio, type MediaQueryLike } from "./dpr-watch";

function makeEnv(initialDpr: number) {
  let dpr = initialDpr;
  const listeners = new Map<string, Set<() => void>>();
  const env = {
    matchMedia(query: string): MediaQueryLike {
      const set = listeners.get(query) ?? new Set<() => void>();
      listeners.set(query, set);
      return {
        addEventListener: (_t, cb) => void set.add(cb),
        removeEventListener: (_t, cb) => void set.delete(cb),
      };
    },
    devicePixelRatio: () => dpr,
  };
  const fire = (query: string, next: number) => {
    dpr = next;
    for (const cb of [...(listeners.get(query) ?? [])]) cb();
  };
  const active = (query: string) => listeners.get(query)?.size ?? 0;
  return { env, fire, active };
}

describe("watchPixelRatio", () => {
  it("đăng ký theo DPR hiện tại, báo đổi và đăng ký lại với DPR mới", () => {
    const { env, fire, active } = makeEnv(2);
    const seen: number[] = [];
    watchPixelRatio((d) => seen.push(d), env);
    expect(active("(resolution: 2dppx)")).toBe(1);
    fire("(resolution: 2dppx)", 1);
    expect(seen).toEqual([1]);
    expect(active("(resolution: 2dppx)")).toBe(0);
    expect(active("(resolution: 1dppx)")).toBe(1);
  });

  it("hàm huỷ gỡ listener cuối", () => {
    const { env, fire, active } = makeEnv(2);
    const seen: number[] = [];
    const stop = watchPixelRatio((d) => seen.push(d), env);
    fire("(resolution: 2dppx)", 1);
    stop();
    expect(active("(resolution: 1dppx)")).toBe(0);
    fire("(resolution: 1dppx)", 3);
    expect(seen).toEqual([1]);
  });

  it("onChange gọi stop() ngay trong lúc báo thì không đăng ký lại", () => {
    const { env, fire, active } = makeEnv(2);
    let stop: () => void = () => undefined;
    stop = watchPixelRatio(() => stop(), env);
    fire("(resolution: 2dppx)", 1);
    expect(active("(resolution: 1dppx)")).toBe(0);
    expect(active("(resolution: 2dppx)")).toBe(0);
  });

  it("onChange ném lỗi thì vẫn đăng ký lại, watcher không chết", () => {
    const { env, fire, active } = makeEnv(2);
    const seen: number[] = [];
    watchPixelRatio((d) => {
      seen.push(d);
      if (d === 1) throw new Error("boom");
    }, env);
    expect(() => fire("(resolution: 2dppx)", 1)).toThrow("boom");
    expect(active("(resolution: 1dppx)")).toBe(1);
    fire("(resolution: 1dppx)", 3);
    expect(seen).toEqual([1, 3]);
  });
});
