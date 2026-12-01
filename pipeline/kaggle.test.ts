import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { kernelPushBody } from "./i2v-plan";
import { downloadTimeoutMs, downloadTo, isKernelLimitError, putTimeoutMs, retryOnKernelLimit } from "./kaggle";

afterEach(() => vi.unstubAllGlobals());

describe("kernelPushBody", () => {
  const base = { username: "u", slug: "s", title: "t", script: "x", datasetSlug: "d", timeoutSeconds: 60 };
  it("GPU bật mặc định, tắt khi gpu:false", () => {
    expect(kernelPushBody(base).enableGpu).toBe(true);
    expect(kernelPushBody({ ...base, gpu: false }).enableGpu).toBe(false);
  });
});

describe("hạn chờ theo cỡ file", () => {
  it("file nhỏ có mức tối thiểu, file 1,9 GB được hàng chục phút", () => {
    expect(putTimeoutMs(1000)).toBeGreaterThanOrEqual(120_000);
    expect(putTimeoutMs(1.9e9)).toBeGreaterThan(30 * 60_000);
    expect(downloadTimeoutMs(1.9e9)).toBeGreaterThan(downloadTimeoutMs(1e6));
  });
});

describe("retryOnKernelLimit", () => {
  const sleep = vi.fn(async () => {});

  it("nhận ra lỗi vướng giới hạn đồng thời", () => {
    expect(isKernelLimitError("Kaggle kernels/push 429: Too many requests")).toBe(true);
    expect(isKernelLimitError("Maximum number of concurrent sessions reached")).toBe(true);
    expect(isKernelLimitError("Push kernel lỗi: dataset không hợp lệ")).toBe(false);
  });

  it("vướng giới hạn thì thử lại tối đa 3 lần rồi thành công", async () => {
    const attempt = vi.fn().mockRejectedValueOnce(new Error("429 concurrent")).mockRejectedValueOnce(new Error("429 concurrent")).mockResolvedValue("ok");
    await expect(retryOnKernelLimit(attempt, { sleep, waitMs: 1 })).resolves.toBe("ok");
    expect(attempt).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("hết số lần thử thì ném lỗi gốc; lỗi khác ném ngay không chờ", async () => {
    const limited = vi.fn().mockRejectedValue(new Error("429 concurrent"));
    await expect(retryOnKernelLimit(limited, { sleep, waitMs: 1 })).rejects.toThrow("429");
    expect(limited).toHaveBeenCalledTimes(3);
    const other = vi.fn().mockRejectedValue(new Error("dataset không hợp lệ"));
    await expect(retryOnKernelLimit(other, { sleep, waitMs: 1 })).rejects.toThrow("dataset");
    expect(other).toHaveBeenCalledTimes(1);
  });
});

describe("downloadTo", () => {
  it("ghi stream ra file, không để lại .part", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "dl-"));
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Blob(["abc", "def"]).stream())));
    const file = path.join(dir, "out.bin");
    await downloadTo("https://x", file);
    expect(await readFile(file, "utf8")).toBe("abcdef");
    await expect(readFile(`${file}.part`)).rejects.toThrow();
  });

  it("HTTP lỗi thì ném, không tạo file", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "dl-"));
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 404 })));
    await expect(downloadTo("https://x", path.join(dir, "o"))).rejects.toThrow("404");
  });
});
