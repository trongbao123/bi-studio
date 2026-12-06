import { afterEach, describe, expect, it, vi } from "vitest";

const studioPause = vi.hoisted(() => ({ paused: vi.fn(async () => false) }));
vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: studioPause.paused }));

const { dispatchHistoryAuto } = await import("./history-dispatch");

describe("dispatchHistoryAuto (I1 review round 1 — đẩy lượt kế ngay khi hết ngân sách dựng cảnh)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    studioPause.paused.mockReset().mockResolvedValue(false);
  });

  it("có GH_TOKEN + repo → POST dispatch historyauto:<seriesId>", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true }) as Response);
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("GH_TOKEN", "tok");
    vi.stubEnv("GITHUB_REPOSITORY", "owner/repo");
    await expect(dispatchHistoryAuto(42)).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.github.com/repos/owner/repo/actions/workflows/render.yml/dispatches",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ ref: "main", inputs: { video_id: "historyauto:42" } }) }),
    );
  });

  it("thiếu GH_TOKEN → log rõ 'không đẩy được lượt kế, chờ daily', KHÔNG gọi fetch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("GH_TOKEN", "");
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await expect(dispatchHistoryAuto(42)).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("không đẩy được lượt kế, chờ daily"));
    logSpy.mockRestore();
  });

  it("AI đang tạm ngưng → không dispatch, không ném", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("GH_TOKEN", "tok");
    vi.stubEnv("GITHUB_REPOSITORY", "owner/repo");
    studioPause.paused.mockResolvedValue(true);
    await expect(dispatchHistoryAuto(42)).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("dispatch HTTP lỗi (res.ok=false) → trả false", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 500 }) as Response));
    vi.stubEnv("GH_TOKEN", "tok");
    vi.stubEnv("GITHUB_REPOSITORY", "owner/repo");
    await expect(dispatchHistoryAuto(42)).resolves.toBe(false);
  });

  it("studioAiPaused() ném lỗi → coi như tạm ngưng (an toàn), không dispatch, không ném tiếp", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("GH_TOKEN", "tok");
    vi.stubEnv("GITHUB_REPOSITORY", "owner/repo");
    studioPause.paused.mockRejectedValue(new Error("DB lỗi"));
    await expect(dispatchHistoryAuto(42)).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
