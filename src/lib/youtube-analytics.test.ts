import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const channelToken = vi.fn(async (ch: string) => `token-abc-${ch}`);
const markNeedsReconnect = vi.fn(async (ch: string) => void ch);
const clearNeedsReconnect = vi.fn(async (ch: string) => void ch);
const reconnectFlags = new Map<string, boolean>();

vi.mock("./youtube", () => ({
  channelToken: (ch: string) => channelToken(ch),
  markNeedsReconnect: async (ch: string) => {
    reconnectFlags.set(ch, true);
    return markNeedsReconnect(ch);
  },
  clearNeedsReconnect: async (ch: string) => {
    reconnectFlags.set(ch, false);
    return clearNeedsReconnect(ch);
  },
  needsReconnect: async (ch: string) => reconnectFlags.get(ch) ?? false,
  isInsufficientScopeError: (body: unknown) => {
    const e = (body as { error?: { errors?: { reason?: string }[] } } | null)?.error;
    return e?.errors?.[0]?.reason === "insufficientPermissions";
  },
}));

const { retentionCurve, videoStats } = await import("./youtube-analytics");
const { needsReconnect } = await import("./youtube");

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const retentionReport = (points: number) => ({
  columnHeaders: [{ name: "elapsedVideoTimeRatio" }, { name: "audienceWatchRatio" }, { name: "relativeRetentionPerformance" }],
  rows: Array.from({ length: points }, (_, i) => [i / (points - 1), 1 - i / points, 0.9]),
});

const insufficientScope403 = () => json({ error: { code: 403, errors: [{ reason: "insufficientPermissions" }], message: "Insufficient Permission" } }, 403);

describe("retentionCurve", () => {
  beforeEach(() => {
    reconnectFlags.clear();
    channelToken.mockClear();
    markNeedsReconnect.mockClear();
    clearNeedsReconnect.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("đọc đủ 100 điểm đường cong, map theo tên cột", async () => {
    const fetchSpy = vi.fn().mockResolvedValueOnce(json(retentionReport(100)));
    vi.stubGlobal("fetch", fetchSpy);
    const points = await retentionCurve("lich-su", "v1");
    expect(points).toHaveLength(100);
    expect(points![0]).toEqual({ ratio: 0, watch: 1, relative: 0.9 });
    expect(points![99].ratio).toBeCloseTo(1);
    const url = String(fetchSpy.mock.calls[0][0]);
    expect(url).toContain("dimensions=elapsedVideoTimeRatio");
    expect(url).toContain("filters=video%3D%3Dv1");
    expect(clearNeedsReconnect).toHaveBeenCalledWith("lich-su");
  });

  it("thiếu scope (403 insufficientPermissions) → null và needsReconnect(channel) thành true", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(insufficientScope403()));
    const points = await retentionCurve("lich-su", "v1");
    expect(points).toBeNull();
    expect(markNeedsReconnect).toHaveBeenCalledWith("lich-su");
    await expect(needsReconnect("lich-su")).resolves.toBe(true);
  });

  it("lỗi khác 403 insufficientPermissions → ném, không đánh dấu cần kết nối lại", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json({ error: { code: 500, message: "boom" } }, 500)));
    await expect(retentionCurve("lich-su", "v1")).rejects.toThrow(/500/);
    expect(markNeedsReconnect).not.toHaveBeenCalled();
  });
});

describe("videoStats", () => {
  beforeEach(() => {
    reconnectFlags.clear();
    channelToken.mockClear();
    markNeedsReconnect.mockClear();
    clearNeedsReconnect.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  const statsReport = {
    columnHeaders: [{ name: "views" }, { name: "averageViewPercentage" }, { name: "averageViewDuration" }],
    rows: [[1234, 42.5, 95]],
  };
  const ctrReport = {
    columnHeaders: [{ name: "impressions" }, { name: "impressionsClickThroughRate" }],
    rows: [[5000, 3.2]],
  };

  it("views/avgViewPercentage/avgViewDuration + CTR khi có đủ số liệu", async () => {
    const fetchSpy = vi.fn().mockResolvedValueOnce(json(statsReport)).mockResolvedValueOnce(json(ctrReport));
    vi.stubGlobal("fetch", fetchSpy);
    const stats = await videoStats("chuyen-doi", "v2", 28);
    expect(stats).toEqual({ views: 1234, avgViewPercentage: 42.5, avgViewDuration: 95, impressionsCtr: 3.2 });
  });

  it("kênh chưa có số liệu CTR (report rỗng) → impressionsCtr null, vẫn giữ views/pct/duration", async () => {
    const fetchSpy = vi.fn().mockResolvedValueOnce(json(statsReport)).mockResolvedValueOnce(json({ columnHeaders: ctrReport.columnHeaders, rows: [] }));
    vi.stubGlobal("fetch", fetchSpy);
    const stats = await videoStats("chuyen-doi", "v2", 28);
    expect(stats).toMatchObject({ views: 1234, impressionsCtr: null });
  });

  it("gọi CTR lỗi mạng → impressionsCtr null, không làm hỏng các số còn lại", async () => {
    const fetchSpy = vi.fn().mockResolvedValueOnce(json(statsReport)).mockRejectedValueOnce(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fetchSpy);
    const stats = await videoStats("chuyen-doi", "v2", 28);
    expect(stats).toMatchObject({ views: 1234, impressionsCtr: null });
  });

  it("thiếu scope ở report chính → null ngay, không gọi tiếp report CTR", async () => {
    const fetchSpy = vi.fn().mockResolvedValueOnce(insufficientScope403());
    vi.stubGlobal("fetch", fetchSpy);
    const stats = await videoStats("lich-su", "v1", 28);
    expect(stats).toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(markNeedsReconnect).toHaveBeenCalledWith("lich-su");
  });
});
