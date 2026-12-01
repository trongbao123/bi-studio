import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const channelToken = vi.fn(async (ch: string) => `token-abc-${ch}`);
const markNeedsReconnect = vi.fn(async (ch: string) => void ch);
const clearNeedsReconnect = vi.fn(async (ch: string) => void ch);
const reportingJobs = new Map<string, string>();

vi.mock("./youtube", async () => {
  const actual = await vi.importActual<typeof import("./youtube")>("./youtube");
  return {
    ...actual,
    channelToken: (ch: string) => channelToken(ch),
    markNeedsReconnect: (ch: string) => markNeedsReconnect(ch),
    clearNeedsReconnect: (ch: string) => clearNeedsReconnect(ch),
    getReportingJobId: async (ch: string, reportTypeId: string) => reportingJobs.get(`${ch}:${reportTypeId}`) ?? null,
    saveReportingJobId: async (ch: string, reportTypeId: string, jobId: string) => {
      reportingJobs.set(`${ch}:${reportTypeId}`, jobId);
    },
  };
});

const { retentionCurve, videoStats } = await import("./youtube-analytics");
// Dùng chính isInsufficientScopeError thật (không viết lại trong mock) — item review "test real isInsufficientScopeError".
const { isInsufficientScopeError } = await import("./youtube");

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const csv = (body: unknown, status = 200) => new Response(String(body), { status, headers: { "Content-Type": "text/csv" } });

const retentionReport = (points: number) => ({
  columnHeaders: [{ name: "elapsedVideoTimeRatio" }, { name: "audienceWatchRatio" }, { name: "relativeRetentionPerformance" }],
  rows: Array.from({ length: points }, (_, i) => [i / (points - 1), 1 - i / points, 0.9]),
});

const insufficientScope403 = () => json({ error: { code: 403, errors: [{ reason: "insufficientPermissions" }], message: "Insufficient Permission" } }, 403);

beforeEach(() => {
  reportingJobs.clear();
  channelToken.mockClear();
  markNeedsReconnect.mockClear();
  clearNeedsReconnect.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe("isInsufficientScopeError (thật, không mock lại)", () => {
  it("khớp reason insufficientPermissions nhưng không khớp theo câu chữ message chung", () => {
    expect(isInsufficientScopeError({ error: { errors: [{ reason: "insufficientPermissions" }] } })).toBe(true);
    expect(isInsufficientScopeError({ error: { status: "ACCESS_TOKEN_SCOPE_INSUFFICIENT" } })).toBe(true);
    expect(isInsufficientScopeError({ error: { errors: [{ reason: "forbidden" }], message: "insufficient scope for this request" } })).toBe(false);
  });
});

describe("retentionCurve", () => {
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
  });

  it("lỗi khác 403 insufficientPermissions → ném, không đánh dấu cần kết nối lại", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json({ error: { code: 500, message: "boom" } }, 500)));
    await expect(retentionCurve("lich-su", "v1")).rejects.toThrow(/500/);
    expect(markNeedsReconnect).not.toHaveBeenCalled();
  });
});

describe("videoStats", () => {
  const statsReport = {
    columnHeaders: [{ name: "views" }, { name: "averageViewPercentage" }, { name: "averageViewDuration" }],
    rows: [[1234, 42.5, 95]],
  };
  const jobsList = { jobs: [{ id: "job1", reportTypeId: "channel_reach_basic_a1" }] };
  const reachCsv = (impressions: number, ctr: number) =>
    ["date,channel_id,video_id,video_thumbnail_impressions,video_thumbnail_impressions_ctr", `20261201,UC1,v2,${impressions},${ctr}`].join("\n");

  it("views/avgViewPercentage/avgViewDuration + CTR trọng số theo impressions của report reach gần nhất", async () => {
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(json(statsReport)) // report views/%/thời gian xem
      .mockResolvedValueOnce(json(jobsList)) // jobs.list → đã có job reach
      .mockResolvedValueOnce(json({ reports: [{ startTime: "2026-12-01", downloadUrl: "https://dl/1" }, { startTime: "2026-11-30", downloadUrl: "https://dl/2" }] })) // jobs.reports.list
      .mockResolvedValueOnce(csv(reachCsv(1000, 3))) // report mới nhất
      .mockResolvedValueOnce(csv(reachCsv(500, 1))); // report trước đó (trong cửa sổ 2 ngày)
    vi.stubGlobal("fetch", fetchSpy);
    const stats = await videoStats("chuyen-doi", "v2", 2);
    expect(stats).toMatchObject({ views: 1234, avgViewPercentage: 42.5, avgViewDuration: 95 });
    // trọng số: (1000*3 + 500*1) / 1500 = 2.333...
    expect(stats!.impressionsCtr).toBeCloseTo((1000 * 3 + 500 * 1) / 1500);
  });

  it("job reach chưa có report nào (vừa tạo, Google sinh sau tối đa 48 giờ) → impressionsCtr null, vẫn giữ views/pct/duration", async () => {
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(json(statsReport))
      .mockResolvedValueOnce(json({ jobs: [] })) // chưa có job nào
      .mockResolvedValueOnce(json({ id: "job-new", reportTypeId: "channel_reach_basic_a1" })) // tạo job mới
      .mockResolvedValueOnce(json({ reports: [] })); // chưa có report
    vi.stubGlobal("fetch", fetchSpy);
    const stats = await videoStats("chuyen-doi", "v2", 7);
    expect(stats).toMatchObject({ views: 1234, impressionsCtr: null });
    expect(fetchSpy.mock.calls[2][1]).toMatchObject({ method: "POST" });
  });

  it("đã lưu job id cho kênh → không gọi jobs.list/jobs.create nữa, vào thẳng jobs.reports.list", async () => {
    reportingJobs.set("chuyen-doi:channel_reach_basic_a1", "job-saved");
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(json(statsReport))
      .mockResolvedValueOnce(json({ reports: [{ startTime: "2026-12-01", downloadUrl: "https://dl/1" }] }))
      .mockResolvedValueOnce(csv(reachCsv(10, 2)));
    vi.stubGlobal("fetch", fetchSpy);
    const stats = await videoStats("chuyen-doi", "v2", 1);
    expect(stats!.impressionsCtr).toBe(2);
    expect(String(fetchSpy.mock.calls[1][0])).toContain("/jobs/job-saved/reports");
  });

  it("tải report lỗi mạng → impressionsCtr null, không làm hỏng các số còn lại", async () => {
    reportingJobs.set("chuyen-doi:channel_reach_basic_a1", "job-saved");
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(json(statsReport))
      .mockResolvedValueOnce(json({ reports: [{ startTime: "2026-12-01", downloadUrl: "https://dl/1" }] }))
      .mockRejectedValueOnce(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fetchSpy);
    const stats = await videoStats("chuyen-doi", "v2", 1);
    expect(stats).toMatchObject({ views: 1234, impressionsCtr: null });
  });

  it("thiếu scope ở report chính (views) → null ngay, không gọi tiếp Reporting API", async () => {
    const fetchSpy = vi.fn().mockResolvedValueOnce(insufficientScope403());
    vi.stubGlobal("fetch", fetchSpy);
    const stats = await videoStats("lich-su", "v1", 28);
    expect(stats).toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(markNeedsReconnect).toHaveBeenCalledWith("lich-su");
  });

  it("thiếu scope ở chính Reporting API (jobs.list) → impressionsCtr null, vẫn đánh dấu cần kết nối lại", async () => {
    const fetchSpy = vi.fn().mockResolvedValueOnce(json(statsReport)).mockResolvedValueOnce(insufficientScope403());
    vi.stubGlobal("fetch", fetchSpy);
    const stats = await videoStats("lich-su", "v1", 7);
    expect(stats).toMatchObject({ views: 1234, impressionsCtr: null });
    expect(markNeedsReconnect).toHaveBeenCalledWith("lich-su");
  });
});
