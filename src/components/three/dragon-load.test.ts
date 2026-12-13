import { Group } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dragonLoadTimeoutMs, loadDragonModelWithin } from "./dragon-load";
import type { Tier } from "./tier";

const TIMEOUT_MS = 3000;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("loadDragonModelWithin", () => {
  it("nạp kịp hạn: trả mô hình và không để lại đồng hồ", async () => {
    const model = new Group();
    const log = vi.fn();
    const result = await loadDragonModelWithin({ load: () => Promise.resolve(model), timeoutMs: TIMEOUT_MS, log });
    expect(result).toBe(model);
    expect(log).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("quá hạn: trả undefined (rồng thủ tục) và ghi log nêu thời hạn", async () => {
    const log = vi.fn();
    const pending = loadDragonModelWithin({ load: () => new Promise<Group>(() => {}), timeoutMs: TIMEOUT_MS, log });
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS);
    await expect(pending).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0][0])).toContain(String(TIMEOUT_MS));
  });

  it("mô hình về sau hạn bị bỏ, không đổi kết quả", async () => {
    let finish: (model: Group) => void = () => {};
    const log = vi.fn();
    const pending = loadDragonModelWithin({ load: () => new Promise<Group>((resolve) => (finish = resolve)), timeoutMs: TIMEOUT_MS, log });
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS);
    finish(new Group());
    await expect(pending).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("nạp lỗi: trả undefined và ghi log kèm lý do", async () => {
    const log = vi.fn();
    const result = await loadDragonModelWithin({ load: () => Promise.reject(new Error("404")), timeoutMs: TIMEOUT_MS, log });
    expect(result).toBeUndefined();
    expect(String(log.mock.calls[0][0])).toContain("404");
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("dragonLoadTimeoutMs", () => {
  it("mọi tier có hạn dương hữu hạn, ambient chờ ngắn hơn các tier khác", () => {
    const tiers: Tier[] = ["cinematic", "hero", "ambient", "poster"];
    for (const tier of tiers) expect(Number.isFinite(dragonLoadTimeoutMs(tier)) && dragonLoadTimeoutMs(tier) > 0).toBe(true);
    expect(dragonLoadTimeoutMs("ambient")).toBeLessThan(dragonLoadTimeoutMs("cinematic"));
    expect(dragonLoadTimeoutMs("ambient")).toBeLessThan(dragonLoadTimeoutMs("hero"));
  });
});
