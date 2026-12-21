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

const { retentionCurve, videoStats, channelWatchMinutes, channelDailyViews, videoViewsBetween } = await import("./youtube-analytics");
// Dùng chính isInsufficientScopeError thật (không viết lại trong mock) — item review "test real isInsufficientScopeError".
const { isInsufficientScopeError } = await import("./youtube");

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const csvResponse = (body: string, status = 200) => new Response(body, { status, headers: { "Content-Type": "text/csv" } });

const retentionReport = (points: number) => ({
  columnHeaders: [{ name: "elapsedVideoTimeRatio" }, { name: "audienceWatchRatio" }, { name: "relativeRetentionPerformance" }],
  rows: Array.from({ length: points }, (_, i) => [i / (points - 1), 1 - i / points, 0.9]),
});

const insufficientScope403 = () => json({ error: { code: 403, errors: [{ reason: "insufficientPermissions" }], message: "Insufficient Permission" } }, 403);

/** CSV reach report thật có thể nhiều dòng cùng video/ngày (phòng Google đổi report) — mỗi hàng là 1 dòng CSV. */
const reachCsvRows = (rows: { videoId: string; impressions: number; ctr: number }[]) =>
  ["date,channel_id,video_id,video_thumbnail_impressions,video_thumbnail_impressions_ctr", ...rows.map((r) => `20261201,UC1,${r.videoId},${r.impressions},${r.ctr}`)].join("\n");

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

  it("CTR gộp NHIỀU dòng cùng video trong 1 report + nhiều report, chuẩn hoá PERCENT (0–100), trả thêm impressions", async () => {
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(json(statsReport)) // report views/%/thời gian xem
      .mockResolvedValueOnce(json(jobsList)) // jobs.list → đã có job reach
      .mockResolvedValueOnce(
        json({
          reports: [
            { id: "r-multi-1", startTime: "2026-12-01", createTime: "2026-12-03T00:00:00Z", downloadUrl: "https://dl/multi-1" },
            { id: "r-multi-2", startTime: "2026-11-30", createTime: "2026-12-02T00:00:00Z", downloadUrl: "https://dl/multi-2" },
          ],
        }),
      )
      // report mới nhất: 2 DÒNG cùng video v2 (vd tách theo live_or_on_demand giả định) → phải gộp cả 2
      .mockResolvedValueOnce(
        csvResponse(
          reachCsvRows([
            { videoId: "v2", impressions: 600, ctr: 0.02 },
            { videoId: "v2", impressions: 400, ctr: 0.05 },
            { videoId: "v-khac", impressions: 999, ctr: 0.9 },
          ]),
        ),
      )
      .mockResolvedValueOnce(csvResponse(reachCsvRows([{ videoId: "v2", impressions: 500, ctr: 0.01 }])));
    vi.stubGlobal("fetch", fetchSpy);
    const stats = await videoStats("chuyen-doi", "v2", 2);
    expect(stats).toMatchObject({ views: 1234, avgViewPercentage: 42.5, avgViewDuration: 95 });
    // impressions: 600+400+500 = 1500; weightedCtr: 600*.02+400*.05+500*.01 = 12+20+5 = 37; ctrFraction = 37/1500
    expect(stats!.impressions).toBe(1500);
    expect(stats!.impressionsCtr).toBeCloseTo((37 / 1500) * 100);
  });

  it("job reach chưa có report nào (vừa tạo, Google sinh sau tối đa 48 giờ) → impressionsCtr/impressions null, vẫn giữ views/pct/duration", async () => {
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(json(statsReport))
      .mockResolvedValueOnce(json({ jobs: [] })) // chưa có job nào
      .mockResolvedValueOnce(json({ id: "job-new", reportTypeId: "channel_reach_basic_a1" })) // tạo job mới
      .mockResolvedValueOnce(json({ reports: [] })); // chưa có report
    vi.stubGlobal("fetch", fetchSpy);
    const stats = await videoStats("chuyen-doi", "v2", 7);
    expect(stats).toMatchObject({ views: 1234, impressions: null, impressionsCtr: null });
    expect(fetchSpy.mock.calls[2][1]).toMatchObject({ method: "POST" });
  });

  it("jobs.reports.list theo hết các trang (nextPageToken) rồi mới gộp CTR", async () => {
    reportingJobs.set("chuyen-doi:channel_reach_basic_a1", "job-saved");
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(json(statsReport))
      .mockResolvedValueOnce(json({ reports: [{ id: "p1", startTime: "2026-12-01", createTime: "2026-12-02T00:00:00Z", downloadUrl: "https://dl/p1" }], nextPageToken: "page2" }))
      .mockResolvedValueOnce(json({ reports: [{ id: "p2", startTime: "2026-11-30", createTime: "2026-12-01T00:00:00Z", downloadUrl: "https://dl/p2" }] }))
      .mockResolvedValueOnce(csvResponse(reachCsvRows([{ videoId: "v2", impressions: 10, ctr: 0.1 }])))
      .mockResolvedValueOnce(csvResponse(reachCsvRows([{ videoId: "v2", impressions: 10, ctr: 0.3 }])));
    vi.stubGlobal("fetch", fetchSpy);
    const stats = await videoStats("chuyen-doi", "v2", 2);
    expect(String(fetchSpy.mock.calls[2][0])).toContain("pageToken=page2");
    expect(stats!.impressions).toBe(20);
    expect(stats!.impressionsCtr).toBeCloseTo(((10 * 0.1 + 10 * 0.3) / 20) * 100);
  });

  it("report bù dữ liệu (backfill, cùng startTime) → chỉ dùng bản createTime mới nhất", async () => {
    reportingJobs.set("chuyen-doi:channel_reach_basic_a1", "job-saved");
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(json(statsReport))
      .mockResolvedValueOnce(
        json({
          reports: [
            { id: "old", startTime: "2026-12-01", createTime: "2026-12-02T00:00:00Z", downloadUrl: "https://dl/old" },
            { id: "new", startTime: "2026-12-01", createTime: "2026-12-03T00:00:00Z", downloadUrl: "https://dl/new" },
          ],
        }),
      )
      .mockResolvedValueOnce(csvResponse(reachCsvRows([{ videoId: "v2", impressions: 999, ctr: 0.99 }])));
    vi.stubGlobal("fetch", fetchSpy);
    const stats = await videoStats("chuyen-doi", "v2", 1);
    // Chỉ 1 report được tải (bản mới "new") — bản "old" bị loại bỏ trước khi tải, không có lượt fetch https://dl/old nào.
    expect(fetchSpy.mock.calls.some((c) => String(c[0]) === "https://dl/old")).toBe(false);
    expect(String(fetchSpy.mock.calls[2][0])).toBe("https://dl/new");
    expect(stats!.impressions).toBe(999);
  });

  it("nhớ CSV theo report.id trong tiến trình — video khác dùng lại report đã tải, không tải lại", async () => {
    reportingJobs.set("chuyen-doi:channel_reach_basic_a1", "job-shared");
    const sharedReportsList = () =>
      json({
        reports: [
          { id: "shared-r1", startTime: "2026-12-01", createTime: "2026-12-02T00:00:00Z", downloadUrl: "https://dl/shared-r1" },
          { id: "shared-r2", startTime: "2026-11-30", createTime: "2026-12-01T00:00:00Z", downloadUrl: "https://dl/shared-r2" },
        ],
      });
    const r1Csv = reachCsvRows([
      { videoId: "v-a", impressions: 100, ctr: 0.1 },
      { videoId: "v-b", impressions: 50, ctr: 0.2 },
    ]);
    const r2Csv = reachCsvRows([{ videoId: "v-a", impressions: 20, ctr: 0.05 }]);
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(json(statsReport)) // videoStats v-a: report views
      .mockResolvedValueOnce(sharedReportsList())
      .mockResolvedValueOnce(csvResponse(r1Csv))
      .mockResolvedValueOnce(csvResponse(r2Csv))
      .mockResolvedValueOnce(json(statsReport)) // videoStats v-b: report views
      .mockResolvedValueOnce(sharedReportsList());
    // KHÔNG mock thêm response cho https://dl/shared-r1 hay shared-r2 ở lượt 2 — nếu code tải lại, fetch sẽ cạn mock và ném lỗi.
    vi.stubGlobal("fetch", fetchSpy);
    const statsA = await videoStats("chuyen-doi", "v-a", 2);
    const statsB = await videoStats("chuyen-doi", "v-b", 2);
    expect(statsA!.impressions).toBe(120); // 100 (r1) + 20 (r2)
    expect(statsB!.impressions).toBe(50); // chỉ r1 có dòng v-b
    expect(fetchSpy).toHaveBeenCalledTimes(6);
    expect(fetchSpy.mock.calls.filter((c) => String(c[0]) === "https://dl/shared-r1")).toHaveLength(1);
    expect(fetchSpy.mock.calls.filter((c) => String(c[0]) === "https://dl/shared-r2")).toHaveLength(1);
  });

  it("đã lưu job id cho kênh → không gọi jobs.list/jobs.create nữa, vào thẳng jobs.reports.list", async () => {
    reportingJobs.set("chuyen-doi:channel_reach_basic_a1", "job-saved");
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(json(statsReport))
      .mockResolvedValueOnce(json({ reports: [{ id: "only", startTime: "2026-12-01", createTime: "2026-12-02T00:00:00Z", downloadUrl: "https://dl/only" }] }))
      .mockResolvedValueOnce(csvResponse(reachCsvRows([{ videoId: "v2", impressions: 10, ctr: 0.2 }])));
    vi.stubGlobal("fetch", fetchSpy);
    const stats = await videoStats("chuyen-doi", "v2", 1);
    expect(stats!.impressionsCtr).toBeCloseTo(20);
    expect(String(fetchSpy.mock.calls[1][0])).toContain("/jobs/job-saved/reports");
  });

  it("tải report lỗi mạng → impressionsCtr/impressions null, không làm hỏng các số còn lại", async () => {
    reportingJobs.set("chuyen-doi:channel_reach_basic_a1", "job-saved");
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(json(statsReport))
      .mockResolvedValueOnce(json({ reports: [{ id: "net-err", startTime: "2026-12-01", createTime: "2026-12-02T00:00:00Z", downloadUrl: "https://dl/net-err" }] }))
      .mockRejectedValueOnce(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fetchSpy);
    const stats = await videoStats("chuyen-doi", "v2", 1);
    expect(stats).toMatchObject({ views: 1234, impressions: null, impressionsCtr: null });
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
    expect(stats).toMatchObject({ views: 1234, impressions: null, impressionsCtr: null });
    expect(markNeedsReconnect).toHaveBeenCalledWith("lich-su");
  });
});

describe("channelWatchMinutes", () => {
  it("dùng dimensions=creatorContentType (không filter — cú pháp chưa xác nhận trên API thật) rồi cộng tay mọi dòng KHÁC Shorts", async () => {
    const fetchSpy = vi.fn().mockResolvedValueOnce(json({
      columnHeaders: [{ name: "creatorContentType" }, { name: "estimatedMinutesWatched" }],
      rows: [
        ["VIDEO_ON_DEMAND", 100_000],
        ["LIVE_STREAM", 5_000],
        ["SHORTS", 50_000],
      ],
    }));
    vi.stubGlobal("fetch", fetchSpy);
    const minutes = await channelWatchMinutes("lich-su", 365);
    expect(minutes).toBe(105_000); // 100.000 + 5.000, KHÔNG cộng 50.000 của Shorts
    const requestedUrl = new URL(fetchSpy.mock.calls[0][0] as string);
    expect(requestedUrl.searchParams.get("filters")).toBeNull();
    expect(requestedUrl.searchParams.get("dimensions")).toBe("creatorContentType");
    expect(requestedUrl.searchParams.get("metrics")).toBe("estimatedMinutesWatched");
  });

  it("chỉ 1 dòng (kênh không có Shorts) vẫn cộng đúng", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json({
      columnHeaders: [{ name: "creatorContentType" }, { name: "estimatedMinutesWatched" }],
      rows: [["VIDEO_ON_DEMAND", 42_000]],
    })));
    expect(await channelWatchMinutes("lich-su", 365)).toBe(42_000);
  });

  it("thiếu quyền Analytics → null", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(insufficientScope403()));
    expect(await channelWatchMinutes("lich-su", 365)).toBeNull();
  });
});

describe("channelDailyViews", () => {
  it("AC-2: hỏi dimensions=day, metrics=views, sort=day cấp kênh (không filters) và đọc cột theo tên", async () => {
    const fetchSpy = vi.fn().mockResolvedValueOnce(json({
      columnHeaders: [{ name: "day" }, { name: "views" }],
      rows: [["2026-12-01", 120], ["2026-12-02", 0]],
    }));
    vi.stubGlobal("fetch", fetchSpy);
    const daily = await channelDailyViews("lich-su", 28);
    expect(daily).toEqual([{ day: "2026-12-01", views: 120 }, { day: "2026-12-02", views: 0 }]);
    const query = new URL(fetchSpy.mock.calls[0][0] as string).searchParams;
    expect(query.get("dimensions")).toBe("day");
    expect(query.get("metrics")).toBe("views");
    expect(query.get("sort")).toBe("day");
    expect(query.get("filters")).toBeNull();
    const spanDays = (Date.parse(query.get("endDate") as string) - Date.parse(query.get("startDate") as string)) / 86_400_000;
    expect(spanDays).toBe(27);
  });

  it("AC-2: thiếu quyền Analytics → null", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(insufficientScope403()));
    expect(await channelDailyViews("lich-su", 28)).toBeNull();
  });

  it("AC-2: dòng thiếu số lượt xem → ném lỗi, không điền 0 giả", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json({
      columnHeaders: [{ name: "day" }, { name: "views" }],
      rows: [["2026-12-01", null]],
    })));
    await expect(channelDailyViews("lich-su", 28)).rejects.toThrow("thiếu số đo");
  });
});

describe("publication insights from channel-owned reports", () => {
  it("ignores missing retention metrics rather than passing synthetic dips to Analyst", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({
      ...retentionReport(1), rows: [[0.2, null, 0.7], [0.3, 0, 0.2]],
    })));
    expect(await retentionCurve("lich-su", "v1")).toEqual([{ ratio: 0.3, watch: 0, relative: 0.2 }]);
  });

  it("preserves a measured zero, skips suppressed cells and filters by the selected video", async () => {
    const { viewerDemographics } = await import("./youtube-analytics");
    const fetchReport = vi.fn().mockResolvedValue(json({
      columnHeaders: [{ name: "gender" }, { name: "viewerPercentage" }, { name: "ageGroup" }],
      rows: [["female", null, "age18-24"], ["male", 0, "age25-34"], ["female", 23.4, "age35-44"]],
    }));
    vi.stubGlobal("fetch", fetchReport);
    expect(await viewerDemographics("chuyen-doi", "v2")).toEqual([
      { age: "age25-34", gender: "male", percent: 0 }, { age: "age35-44", gender: "female", percent: 23.4 },
    ]);
    const query = new URL(fetchReport.mock.calls[0][0]).searchParams;
    expect(query.get("filters")).toBe("video==v2");
    expect(query.get("dimensions")).toBe("ageGroup,gender");
    expect(channelToken).toHaveBeenCalledWith("chuyen-doi");
  });

  it("reads available reach jobs without creating a job when someone views a publication", async () => {
    const { publishedThumbnailReach } = await import("./youtube-analytics");
    const read = vi.fn().mockResolvedValue(json({ jobs: [] }));
    vi.stubGlobal("fetch", read);
    expect(await publishedThumbnailReach("chuyen-doi", "v2")).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
  });
});

it("surfaces missing permission on the Reach adapter independently of Analytics access", async () => {
  const { publishedThumbnailReach } = await import("./youtube-analytics");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(insufficientScope403()));
  await expect(publishedThumbnailReach("lich-su", "video")).rejects.toBeInstanceOf((await import("./youtube")).YoutubeAuthError);
});

it("reuses the actual job another operator created during setup", async () => {
  const { enableThumbnailReports } = await import("./youtube-analytics");
  const read = vi.fn().mockResolvedValueOnce(json({ jobs: [] }))
    .mockResolvedValueOnce(json({ error: { status: "ALREADY_EXISTS" } }, 409))
    .mockResolvedValueOnce(json({ jobs: [{ id: "other-operator", reportTypeId: "channel_reach_basic_a1" }] }));
  vi.stubGlobal("fetch", read);
  expect(await enableThumbnailReports("lich-su")).toBe("other-operator");
  expect(read).toHaveBeenCalledTimes(3);
});

describe("tải CSV report Reach lỗi", () => {
  const oneReport = (id: string) => json({ reports: [{ id, startTime: "2026-12-01", createTime: "2026-12-02T00:00:00Z", downloadUrl: `https://dl/${id}` }] });
  const statsBody = { columnHeaders: [{ name: "views" }, { name: "averageViewPercentage" }, { name: "averageViewDuration" }], rows: [[1, 2, 3]] };

  afterEach(() => vi.useRealTimers());

  it("503 rồi 200 → thử lại và dùng CSV (không bỏ ngày)", async () => {
    vi.useFakeTimers();
    reportingJobs.set("chuyen-doi:channel_reach_basic_a1", "job-retry");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchSpy = vi.fn()
      .mockResolvedValueOnce(json(statsBody)).mockResolvedValueOnce(oneReport("retry-ok"))
      .mockResolvedValueOnce(new Response("busy", { status: 503 }))
      .mockResolvedValueOnce(csvResponse(reachCsvRows([{ videoId: "v-r", impressions: 70, ctr: 0.1 }])));
    vi.stubGlobal("fetch", fetchSpy);
    const pending = videoStats("chuyen-doi", "v-r", 1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await pending)!.impressions).toBe(70);
    expect(fetchSpy.mock.calls.filter((c) => String(c[0]) === "https://dl/retry-ok")).toHaveLength(2);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("HTTP 503"));
  });

  it("404 → không thử lại, log status + đầu body, không có số reach", async () => {
    reportingJobs.set("chuyen-doi:channel_reach_basic_a1", "job-404");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchSpy = vi.fn()
      .mockResolvedValueOnce(json(statsBody)).mockResolvedValueOnce(oneReport("gone"))
      .mockResolvedValueOnce(new Response("not found", { status: 404 }));
    vi.stubGlobal("fetch", fetchSpy);
    expect((await videoStats("chuyen-doi", "v-g", 1))!.impressions).toBeNull();
    expect(fetchSpy.mock.calls.filter((c) => String(c[0]) === "https://dl/gone")).toHaveLength(1);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/HTTP 404 not found/));
  });
});

describe("videoViewsBetween", () => {
  it("AC-22: báo cáo chưa có dòng nào (Analytics trễ) thì trả null, không phải 0", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ columnHeaders: [{ name: "views" }], rows: [] })));

    expect(await videoViewsBetween("lich-su", "yt1", { startDate: "2026-12-19", endDate: "2026-12-20" })).toBeNull();
  });

  it("AC-22: có dòng thì trả đúng lượt xem", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ columnHeaders: [{ name: "views" }], rows: [[321]] })));

    expect(await videoViewsBetween("lich-su", "yt1", { startDate: "2026-12-19", endDate: "2026-12-20" })).toBe(321);
  });
});
