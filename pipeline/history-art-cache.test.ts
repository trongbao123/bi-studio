import { describe, expect, it, vi } from "vitest";
import { artCacheKey, memoByKey, uniqueArtCount } from "./history-art-cache";

describe("artCacheKey — khoá nội dung tranh (AC-1)", () => {
  it("cùng artQuery+artPrompt → cùng khoá (kể cả hai shot khác nhau, vd phần do splitLong chia)", () => {
    const a = artCacheKey({ artQuery: "voi chiến", artPrompt: "elephant charging" });
    const b = artCacheKey({ artQuery: "voi chiến", artPrompt: "elephant charging" });
    expect(a).toBe(b);
  });

  it("artQuery hoặc artPrompt khác → khoá khác", () => {
    const a = artCacheKey({ artQuery: "voi chiến", artPrompt: "elephant charging" });
    const b = artCacheKey({ artQuery: "voi chiến", artPrompt: "elephant retreating" });
    expect(a).not.toBe(b);
  });

  it("cả hai trường rỗng/thiếu vẫn ra một khoá ổn định (không ném lỗi)", () => {
    expect(artCacheKey({})).toBe(artCacheKey({ artQuery: undefined, artPrompt: undefined }));
  });
});

describe("memoByKey — nhớ kết quả theo khoá, dùng chung lần gọi song song (AC-1)", () => {
  it("nhiều lời gọi cùng khoá chạy song song (như trong pool) → fn chỉ chạy MỘT lần, mọi lời gọi nhận cùng kết quả", async () => {
    const fn = vi.fn(async (job: { key: string }) => `kết quả của ${job.key}`);
    const cached = memoByKey(fn);
    const [r1, r2, r3] = await Promise.all([cached({ key: "k1" }), cached({ key: "k1" }), cached({ key: "k1" })]);
    expect(r1).toBe("kết quả của k1");
    expect(r2).toBe(r1);
    expect(r3).toBe(r1);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("khoá khác → chạy riêng, không dùng nhầm kết quả của khoá kia", async () => {
    const fn = vi.fn(async (job: { key: string }) => job.key.toUpperCase());
    const cached = memoByKey(fn);
    const [a, b] = await Promise.all([cached({ key: "a" }), cached({ key: "b" })]);
    expect(a).toBe("A");
    expect(b).toBe("B");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("lỗi ở lần gọi đầu → khoá bị xoá khỏi bộ nhớ, lần gọi SAU thử lại thật (không kẹt lỗi vĩnh viễn)", async () => {
    const fn = vi.fn(async (job: { key: string }) => {
      if (fn.mock.calls.length === 1) throw new Error("Commons 503 tạm thời");
      return `ảnh của ${job.key}`;
    });
    const cached = memoByKey(fn);
    await expect(cached({ key: "k1" })).rejects.toThrow("Commons 503 tạm thời");
    await expect(cached({ key: "k1" })).resolves.toBe("ảnh của k1");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("hai lời gọi song song cùng khoá đang lỗi → cả hai cùng nhận lỗi đó (không có lời gọi nào âm thầm thành công khác)", async () => {
    const boom = new Error("hết lượt vẽ");
    const fn = vi.fn(async () => {
      throw boom;
    });
    const cached = memoByKey(fn);
    const [r1, r2] = await Promise.allSettled([cached({ key: "k1" }), cached({ key: "k1" })]);
    expect(r1).toMatchObject({ status: "rejected", reason: boom });
    expect(r2).toMatchObject({ status: "rejected", reason: boom });
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe("uniqueArtCount — số ảnh tranh KHÁC NHAU thật sự dùng (AC-4)", () => {
  it("nhiều cảnh dùng chung một file (cùng khoá) chỉ tính 1", () => {
    const images = [{ file: "art/aaa/art-ai.jpg" }, { file: "art/aaa/art-ai.jpg" }, { file: "art/bbb/art-ai.jpg" }];
    expect(uniqueArtCount(images)).toBe(2);
  });

  it("danh sách rỗng → 0", () => {
    expect(uniqueArtCount([])).toBe(0);
  });
});
