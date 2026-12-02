import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { kernelPushBody } from "./i2v-plan";
import { downloadTimeoutMs, downloadTo, finishI2v, isKernelLimitError, putTimeoutMs, retryOnKernelLimit, startI2v } from "./kaggle";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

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

it("deletes only the disposable kernel pushed for the timed-out Artist run", async () => {
  vi.stubEnv("KAGGLE_API_TOKEN", "test-token");
  vi.stubEnv("KAGGLE_USERNAME", "artist-owner");
  const dir = await mkdtemp(path.join(tmpdir(), "artist-timeout-"));
  const fetch = vi.fn(async (url: string, _init?: RequestInit) => {
    if (url.endsWith("/blobs/upload")) return Response.json({ token: "blob", createUrl: "https://example.test/blob" });
    if (url.includes("/datasets/status/")) return Response.json("ready");
    return Response.json({});
  });
  vi.stubGlobal("fetch", fetch);

  const request = { videoId: 42, dir, jobs: [], disposableKernel: true };
  const started = await startI2v(request);
  const another = await startI2v(request);
  if ("error" in started || "error" in another) throw new Error("Kaggle mocks must permit starting");
  expect(started.session.kernelSlug).not.toBe(another.session.kernelSlug);
  expect(await finishI2v({ session: { ...another.session, datasetSlug: "legacy-data" }, dir, deadline: 0 })).toMatchObject({ clips: new Map() });
  expect(await finishI2v({ session: started.session, dir, deadline: 0 })).toMatchObject({ clips: new Map() });

  const deletes = fetch.mock.calls.filter(([url]) => url.endsWith("/DeleteKernel"));
  expect(deletes).toHaveLength(1);
  expect(deletes[0][1]).toMatchObject({
    method: "POST",
    body: JSON.stringify({ userName: "artist-owner", kernelSlug: started.session.kernelSlug }),
    signal: expect.any(AbortSignal),
  });
});
