import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const mocks = vi.hoisted(() => ({ paused: vi.fn(), sync: vi.fn(), prune: vi.fn(), insights: vi.fn(), history: vi.fn(), early: vi.fn(), quotaAlert: vi.fn() }));
vi.mock("@/lib/quota-alert-run", () => ({ runQuotaAlert: mocks.quotaAlert }));
vi.mock("@/lib/ai/call-log-store", () => ({ pruneCallLog: mocks.prune }));
vi.mock("@/lib/video-insights-snapshot", () => ({ syncVideoInsightsSnapshot: mocks.insights, syncHealthHistory: mocks.history, syncEarlyViews: mocks.early }));
vi.mock("@/lib/ai/studio-pause", () => ({ studioAiPaused: mocks.paused }));
vi.mock("@/lib/vidiq-stats", () => ({ syncVidiqStats: mocks.sync }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("daily cron pause", () => {
  it.each([true, false, "unavailable"] as const)("dispatches only maintenance while paused=%s and retains stats sync", async (paused) => {
    vi.stubEnv("CRON_SECRET", "cron-fixture");
    vi.stubEnv("GITHUB_REPOSITORY", "test/repo");
    vi.stubEnv("GH_TOKEN", "fixture-token");
    if (paused === "unavailable") mocks.paused.mockRejectedValue(new Error("settings unavailable"));
    else mocks.paused.mockResolvedValue(paused);
    mocks.sync.mockResolvedValue({ count: 2 });
    const dispatch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", dispatch);
    const response = await GET(new Request("http://127.0.0.1/api/cron/daily", { headers: { authorization: "Bearer cron-fixture" } }));
    expect(response.status).toBe(200);
    const body = { ref: "main", ...(paused ? { inputs: { maintenance_only: true } } : {}) };
    expect(dispatch).toHaveBeenCalledWith(expect.stringContaining("daily.yml/dispatches"), expect.objectContaining({ body: JSON.stringify(body) }));
    expect(mocks.sync).toHaveBeenCalledOnce();
  });

  it("AC-7 báo hạn mức sắp cạn vẫn chạy khi GitHub trả lỗi hoặc fetch ném lỗi", async () => {
    vi.stubEnv("CRON_SECRET", "cron-fixture");
    vi.stubEnv("GITHUB_REPOSITORY", "test/repo");
    vi.stubEnv("GH_TOKEN", "fixture-token");
    mocks.paused.mockResolvedValue(false);
    const request = () => new Request("http://127.0.0.1/api/cron/daily", { headers: { authorization: "Bearer cron-fixture" } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("x", { status: 500 })));
    expect((await GET(request())).status).toBe(502);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("timeout")));
    await GET(request()).catch(() => undefined);

    expect(mocks.quotaAlert).toHaveBeenCalledTimes(2);
  });

  it("AC-22: sau insights chạy lịch sử health rồi lượt xem sớm với hạn chót riêng (≤ 260s từ lúc bắt đầu), kết quả có trong body", async () => {
    vi.stubEnv("CRON_SECRET", "cron-fixture");
    vi.stubEnv("GITHUB_REPOSITORY", "test/repo");
    vi.stubEnv("GH_TOKEN", "fixture-token");
    mocks.paused.mockResolvedValue(false);
    mocks.sync.mockResolvedValue({ count: 1 });
    const order: string[] = [];
    mocks.insights.mockImplementation(async () => { order.push("insights"); return "i"; });
    mocks.history.mockImplementation(async () => { order.push("history"); return "h"; });
    mocks.early.mockImplementation(async () => { order.push("early"); return "e"; });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    const before = Date.now();
    const response = await GET(new Request("http://127.0.0.1/api/cron/daily", { headers: { authorization: "Bearer cron-fixture" } }));
    const body = await response.json();
    expect(order).toEqual(["insights", "history", "early"]);
    const deadline = mocks.early.mock.calls[0][0] as number;
    expect(deadline).toBeGreaterThan(before);
    expect(deadline).toBeLessThanOrEqual(Date.now() + 260_000);
    expect(body).toMatchObject({ healthHistory: "h", earlyViews: "e" });
  });

  it("dọn nhật ký lượt gọi AI mỗi lần chạy sau các sync; dọn lỗi không làm hỏng cron (AC-4)", async () => {
    vi.stubEnv("CRON_SECRET", "cron-fixture");
    vi.stubEnv("GITHUB_REPOSITORY", "test/repo");
    vi.stubEnv("GH_TOKEN", "fixture-token");
    mocks.paused.mockResolvedValue(false);
    mocks.sync.mockResolvedValue({ count: 0 });
    mocks.prune.mockRejectedValue(new Error("db chết"));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const response = await GET(new Request("http://127.0.0.1/api/cron/daily", { headers: { authorization: "Bearer cron-fixture" } }));
    expect(response.status).toBe(200);
    expect(mocks.prune).toHaveBeenCalledOnce();
  });
});

describe("cron gọi thêm football.yml", () => {
  const request = () => new Request("http://127.0.0.1/api/cron/daily", { headers: { authorization: "Bearer cron-fixture" } });
  const arrange = ({ paused, dispatch }: { paused: boolean; dispatch: unknown }) => {
    vi.stubEnv("CRON_SECRET", "cron-fixture");
    vi.stubEnv("GITHUB_REPOSITORY", "test/repo");
    vi.stubEnv("GH_TOKEN", "fixture-token");
    mocks.paused.mockResolvedValue(paused);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", dispatch);
  };
  const urls = (dispatch: ReturnType<typeof vi.fn>) => dispatch.mock.calls.map(([url]) => String(url));
  const accepted = () => vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));

  it("dispatch cả football.yml lẫn daily.yml", async () => {
    const dispatch = accepted();
    arrange({ paused: false, dispatch });

    expect((await GET(request())).status).toBe(200);
    expect(urls(dispatch).filter((url) => url.includes("football.yml"))).toHaveLength(1);
    expect(urls(dispatch).filter((url) => url.includes("daily.yml"))).toHaveLength(1);
  });

  it("gọi daily trước, football sau; daily lỗi thì football vẫn được gọi", async () => {
    const dispatch = vi.fn<typeof fetch>(async (url) => new Response(null, { status: String(url).includes("daily.yml") ? 500 : 204 }));
    arrange({ paused: false, dispatch });

    expect((await GET(request())).status).toBe(502);
    expect(urls(dispatch).map((url) => url.split("/workflows/")[1])).toEqual(["daily.yml/dispatches", "football.yml/dispatches"]);
  });

  it("P5 daily lỗi mạng hay hết giờ vẫn gọi football, lỗi của daily giữ nguyên", async () => {
    const dispatch = vi.fn<typeof fetch>(async (url) => {
      if (String(url).includes("daily.yml")) throw new Error("hết giờ");

      return new Response(null, { status: 204 });
    });
    arrange({ paused: false, dispatch });

    await expect(GET(request())).rejects.toThrow("hết giờ");
    expect(urls(dispatch).map((url) => url.split("/workflows/")[1])).toEqual(["daily.yml/dispatches", "football.yml/dispatches"]);
  });

  it.each(["http", "mạng"])("football.yml lỗi %s không làm hỏng việc cũ", async (kind) => {
    const dispatch = vi.fn<typeof fetch>(async (url) => {
      if (!String(url).includes("football.yml")) return new Response(null, { status: 204 });
      if (kind === "mạng") throw new Error("mất mạng");

      return new Response("x", { status: 422 });
    });
    arrange({ paused: false, dispatch });

    expect((await GET(request())).status).toBe(200);
    expect(mocks.sync).toHaveBeenCalledOnce();
  });

  it("đang tạm ngưng AI thì không gọi football.yml", async () => {
    const dispatch = accepted();
    arrange({ paused: true, dispatch });

    await GET(request());
    expect(urls(dispatch).some((url) => url.includes("football.yml"))).toBe(false);
  });
});
