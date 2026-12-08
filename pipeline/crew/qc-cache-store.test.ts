import { describe, expect, it, vi } from "vitest";
import { QuotaExhaustedError } from "@/lib/ai";
import type { QcWindowVerdict } from "@/lib/crew/qc-types";
import { cachedReviewer, type QcVerdictCache } from "./qc-cache-store";

const verdict: QcWindowVerdict = { scores: { pacing: 80 } as never, issues: [] };
const memory = (): QcVerdictCache => {
  const map = new Map<string, QcWindowVerdict>();
  return { get: async (k) => map.get(k), put: async (k, v) => void map.set(k, v) };
};

describe("cachedReviewer", () => {
  it("lần hai cùng khoá không gọi AI", async () => {
    const review = vi.fn(async () => verdict);
    const reviewer = cachedReviewer(review, memory(), (w) => `k${w.from}`);
    await reviewer({ from: 0, to: 10 }, "f", "c");
    await reviewer({ from: 0, to: 10 }, "f2", "c");
    expect(review).toHaveBeenCalledTimes(1);
    await reviewer({ from: 10, to: 20 }, "f", "c");
    expect(review).toHaveBeenCalledTimes(2);
  });

  it("lỗi/hết quota không bị cache", async () => {
    const store = memory();
    const review = vi.fn().mockRejectedValueOnce(new QuotaExhaustedError("hết")).mockResolvedValue(verdict);
    const reviewer = cachedReviewer(review, store, () => "k");
    await expect(reviewer({ from: 0, to: 1 }, "f", "c")).rejects.toThrow();
    expect(await store.get("k")).toBeUndefined();
    await reviewer({ from: 0, to: 1 }, "f", "c");
    expect(review).toHaveBeenCalledTimes(2);
  });

  it("kết quả không có điểm nào không được lưu", async () => {
    const store = memory();
    await cachedReviewer(async () => ({ scores: { pacing: null } as never, issues: [] }), store, () => "k")({ from: 0, to: 1 }, "f", "c");
    expect(await store.get("k")).toBeUndefined();
  });
});
