import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { kernelPushBody } from "./i2v-plan";
import { downloadTimeoutMs, downloadTo, finishI2v, isKernelLimitError, pushKernel, putTimeoutMs, queueExpired, queueTimeoutNotice, retryOnKernelLimit, startI2v } from "./kaggle";
import { buildFixturePack } from "../tests/fixtures/prompt-pack";

/** Sau `vi.resetModules()` kho prompt là bản mới chưa nạp — cài lại pack fixture trước khi nạp module cần prompt. */
async function installFixturePackAfterReset(): Promise<void> {
  const { installPromptPack } = await import("@/lib/prompts/store");
  installPromptPack(buildFixturePack());
}


vi.mock("@/lib/ai/studio-pause", () => ({ waitForStudioAi: async () => {} }));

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

it("render song song gặp giới hạn phiên GPU thì trả lỗi ngay cho nhánh CPU", async () => {
  vi.stubEnv("RENDER_PER_CHANNEL", "3");
  const sleep = vi.fn(async () => {});
  const fetch = vi.fn(async (url: string) => url.endsWith("/kernels/push")
    ? new Response("maximum concurrent sessions", { status: 429 }) : Response.json([]));
  vi.stubGlobal("fetch", fetch);
  await expect(pushKernel({ username: "owner", token: "fixture" }, {
    slug: "test", title: "test", datasetSlug: "test", retry: { sleep, tries: 3 },
  })).rejects.toThrow(/429|concurrent/i);
  expect(sleep).not.toHaveBeenCalled();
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

describe("queueExpired", () => {
  it("chưa tới hạn → false; đúng/qua hạn → true", () => {
    expect(queueExpired(0, 14 * 60_000, 15 * 60_000)).toBe(false);
    expect(queueExpired(0, 15 * 60_000, 15 * 60_000)).toBe(true);
    expect(queueExpired(1_000, 1_000 + 15 * 60_000 + 1, 15 * 60_000)).toBe(true);
  });
});

describe("queueTimeoutNotice", () => {
  it("nêu rõ số phút + đường dự phòng (AC-4)", () => {
    expect(queueTimeoutNotice(15, "đọc local")).toBe("Kaggle chưa cấp GPU sau 15 phút — lùi về đọc local");
  });
});

/** Fetch giả: kernel luôn "QUEUED" (hàng chờ GPU không bao giờ được cấp). */
const queuedForeverFetch = () =>
  vi.fn(async (url: string) => {
    if (url.includes("/kernels/status")) return Response.json({ status: "QUEUED" });
    return Response.json({});
  });

/** Đồng hồ + sleep giả: `sleep` nhảy thẳng đồng hồ tới (không chờ thật) — test chạy ngay. */
function fakeClock(startAt = 0) {
  let now = startAt;
  return { now: () => now, sleep: async (ms: number) => { now += ms; } };
}

describe("waitKernel — hạn hàng chờ GPU (KAGGLE-QUEUE-TIMEOUT)", () => {
  beforeEach(() => {
    vi.stubEnv("KAGGLE_API_TOKEN", "t");
    vi.stubEnv("KAGGLE_USERNAME", "u");
  });

  it("AC-1: kernel GPU queued quá 15 phút → trả queue-timeout và xoá kernel (giải slot)", async () => {
    vi.resetModules();
    const { waitKernel } = await import("./kaggle");
    const fetch = queuedForeverFetch();
    vi.stubGlobal("fetch", fetch);
    const clock = fakeClock();

    const result = await waitKernel({ username: "u", token: "t" }, "mts-art-run-1", {
      deadline: 60 * 60_000,
      queueTimeoutMinutes: 15,
      now: clock.now,
      sleep: clock.sleep,
    });

    expect(result.phase).toBe("queue-timeout");
    expect(result.queueMinutes).toBe(15);
    expect(fetch.mock.calls.some(([url]) => String(url).endsWith("/DeleteKernel"))).toBe(true);
  });

  it("AC-2: kernel sang running thì hạn hàng chờ không cắt — chạy lâu vẫn chờ tới deadline tổng", async () => {
    vi.resetModules();
    const { waitKernel } = await import("./kaggle");
    let calls = 0;
    const fetch = vi.fn(async (url: string) => {
      if (url.includes("/kernels/status")) {
        calls++;
        return Response.json({ status: calls <= 2 ? "QUEUED" : "RUNNING" });
      }
      return Response.json({});
    });
    vi.stubGlobal("fetch", fetch);
    const clock = fakeClock();

    const result = await waitKernel({ username: "u", token: "t" }, "mts-art-run-2", {
      deadline: 20 * 60_000,
      queueTimeoutMinutes: 15,
      now: clock.now,
      sleep: clock.sleep,
    });

    expect(result.phase).toBe("timeout");
    expect(fetch.mock.calls.some(([url]) => String(url).endsWith("/DeleteKernel"))).toBe(false);
  });

  it("vòng 1 review: queued → running → 1 lần poll lỗi ở phút ~16 → KHÔNG xoá kernel đang chạy", async () => {
    vi.resetModules();
    const { waitKernel } = await import("./kaggle");
    let calls = 0;
    const fetch = vi.fn(async (url: string) => {
      if (url.includes("/kernels/status")) {
        calls++;
        if (calls === 1) return Response.json({ status: "QUEUED" });
        if (calls === 2) return Response.json({ status: "RUNNING" });
        if (calls === 50) throw new Error("mạng chập chờn (5xx/timeout)");
        return Response.json({ status: "RUNNING" });
      }
      return Response.json({});
    });
    vi.stubGlobal("fetch", fetch);
    const clock = fakeClock();

    const result = await waitKernel({ username: "u", token: "t" }, "mts-art-run-running", {
      deadline: 20 * 60_000,
      queueTimeoutMinutes: 15,
      now: clock.now,
      sleep: clock.sleep,
    });

    expect(result.phase).toBe("timeout");
    expect(fetch.mock.calls.some(([url]) => String(url).endsWith("/DeleteKernel"))).toBe(false);
  });

  it("kernel CPU (gpu:false) không áp hạn hàng chờ — chờ tới deadline tổng như cũ", async () => {
    vi.resetModules();
    const { waitKernel } = await import("./kaggle");
    const fetch = queuedForeverFetch();
    vi.stubGlobal("fetch", fetch);
    const clock = fakeClock();

    const result = await waitKernel({ username: "u", token: "t" }, "mts-tts-run-cpu", {
      deadline: 20 * 60_000,
      gpu: false,
      queueTimeoutMinutes: 15,
      now: clock.now,
      sleep: clock.sleep,
    });

    expect(result.phase).toBe("timeout");
    expect(fetch.mock.calls.some(([url]) => String(url).endsWith("/DeleteKernel"))).toBe(false);
  });

  it("AC-3: hàng chờ quá hạn một lần → pushKernel GPU kế tiếp trong job bị chặn ngay, không gọi Kaggle", async () => {
    vi.resetModules();
    const kaggle = await import("./kaggle");
    const fetch = queuedForeverFetch();
    vi.stubGlobal("fetch", fetch);
    const clock = fakeClock();
    await kaggle.waitKernel({ username: "u", token: "t" }, "mts-art-run-3", {
      deadline: 60 * 60_000,
      queueTimeoutMinutes: 15,
      now: clock.now,
      sleep: clock.sleep,
    });
    fetch.mockClear();

    await expect(
      kaggle.pushKernel({ username: "u", token: "t" }, { slug: "mts-art-run-4", title: "t", datasetSlug: "d" }),
    ).rejects.toThrow(/GPU/);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("finishI2v — hạn hàng chờ GPU (AC-1 áp cho i2v)", () => {
  const queuedForeverI2vFetch = () =>
    vi.fn(async (url: string) => {
      if (url.endsWith("/blobs/upload")) return Response.json({ token: "blob", createUrl: "https://example.test/blob" });
      if (url.includes("/datasets/status/")) return Response.json("ready");
      if (url.includes("/kernels/status")) return Response.json({ status: "QUEUED" });
      return Response.json({});
    });

  it("queued quá 15 phút → clips rỗng với lý do hàng chờ, xoá kernel giải slot (phiên disposable của process này)", async () => {
    vi.resetModules();
    await installFixturePackAfterReset();
    const kaggleModule = await import("./kaggle");
    vi.stubEnv("KAGGLE_API_TOKEN", "test-token");
    vi.stubEnv("KAGGLE_USERNAME", "artist-owner");
    const dir = await mkdtemp(path.join(tmpdir(), "artist-queue-"));
    const fetch = queuedForeverI2vFetch();
    vi.stubGlobal("fetch", fetch);

    const started = await kaggleModule.startI2v({ videoId: 7, dir, jobs: [], disposableKernel: true });
    if ("error" in started) throw new Error("Kaggle mocks must permit starting");
    const clock = fakeClock(started.session.startedAt);
    const outcome = await kaggleModule.finishI2v({
      session: started.session,
      dir,
      deadline: started.session.startedAt + 60 * 60_000,
      queueTimeoutMinutes: 15,
      now: clock.now,
      sleep: clock.sleep,
    });

    expect(outcome.clips.size).toBe(0);
    expect(outcome.reason).toMatch(/chưa cấp GPU/);
    const deletes = fetch.mock.calls.filter(([url]) => String(url).endsWith("/DeleteKernel"));
    expect(deletes).toHaveLength(1);
  });

  it("queued quá 15 phút trên phiên RESUMED (không trong ownedDisposableKernels) → trả lý do hàng chờ, KHÔNG tự xoá kernel", async () => {
    vi.resetModules();
    await installFixturePackAfterReset();
    const kaggleModule = await import("./kaggle");
    vi.stubEnv("KAGGLE_API_TOKEN", "test-token");
    vi.stubEnv("KAGGLE_USERNAME", "artist-owner");
    const dir = await mkdtemp(path.join(tmpdir(), "artist-queue-resumed-"));
    const fetch = queuedForeverI2vFetch();
    vi.stubGlobal("fetch", fetch);

    const started = await kaggleModule.startI2v({ videoId: 7, dir, jobs: [] });
    if ("error" in started) throw new Error("Kaggle mocks must permit starting");
    // Phiên "resumed": object MỚI (không phải chính object startI2v trả về) nên không có trong ownedDisposableKernels.
    const resumedSession = { ...started.session };
    const clock = fakeClock(started.session.startedAt);
    const outcome = await kaggleModule.finishI2v({
      session: resumedSession,
      dir,
      deadline: started.session.startedAt + 60 * 60_000,
      queueTimeoutMinutes: 15,
      now: clock.now,
      sleep: clock.sleep,
    });

    expect(outcome.clips.size).toBe(0);
    expect(outcome.reason).toMatch(/chưa cấp GPU/);
    expect(fetch.mock.calls.some(([url]) => String(url).endsWith("/DeleteKernel"))).toBe(false);
  });

  it("queued → running → 1 lần poll lỗi ở phút 16 → KHÔNG xoá, vẫn chờ tiếp (reviewer vòng 1)", async () => {
    vi.resetModules();
    await installFixturePackAfterReset();
    const kaggleModule = await import("./kaggle");
    vi.stubEnv("KAGGLE_API_TOKEN", "test-token");
    vi.stubEnv("KAGGLE_USERNAME", "artist-owner");
    const dir = await mkdtemp(path.join(tmpdir(), "artist-running-pollerror-"));
    let statusCalls = 0;
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith("/blobs/upload")) return Response.json({ token: "blob", createUrl: "https://example.test/blob" });
      if (url.includes("/datasets/status/")) return Response.json("ready");
      if (url.includes("/kernels/status")) {
        statusCalls++;
        if (statusCalls === 1) return Response.json({ status: "QUEUED" });
        if (statusCalls === 2) return Response.json({ status: "RUNNING" });
        if (statusCalls === 3) throw new Error("mạng chập chờn");
        return Response.json({ status: "RUNNING" });
      }
      return Response.json({});
    });
    vi.stubGlobal("fetch", fetch);

    const started = await kaggleModule.startI2v({ videoId: 7, dir, jobs: [], disposableKernel: true });
    if ("error" in started) throw new Error("Kaggle mocks must permit starting");
    const clock = fakeClock(started.session.startedAt);
    let polls = 0;
    const outcome = await kaggleModule.finishI2v({
      session: started.session,
      dir,
      deadline: started.session.startedAt + 20 * 60_000,
      queueTimeoutMinutes: 15,
      now: clock.now,
      sleep: async (ms: number) => {
        polls++;
        await clock.sleep(ms);
        if (polls > 60) throw new Error("vòng lặp không thoát — kiểm lại hạn deadline");
      },
    });

    expect(outcome.reason).not.toMatch(/chưa cấp GPU/);
    expect(fetch.mock.calls.some(([url]) => String(url).endsWith("/DeleteKernel"))).toBe(false);
  });
});

describe("cầu dao GPU có thời gian nghỉ", () => {
  it("chặn trong thời gian nghỉ, mở lại sau đó", async () => {
    const { breakerOpen } = await import("./kaggle");
    const min = 60_000;
    expect(breakerOpen(null, 0, 30 * min)).toBe(false);
    expect(breakerOpen(0, 29 * min, 30 * min)).toBe(true);
    expect(breakerOpen(0, 30 * min, 30 * min)).toBe(false);
  });
  it("thời gian nghỉ đọc từ biến repo, mặc định 30 phút", async () => {
    const { breakerCooldownMs } = await import("./kaggle");
    expect(breakerCooldownMs({} as NodeJS.ProcessEnv)).toBe(30 * 60_000);
    expect(breakerCooldownMs({ KAGGLE_BREAKER_COOLDOWN_MINUTES: "10" } as unknown as NodeJS.ProcessEnv)).toBe(10 * 60_000);
  });
});
