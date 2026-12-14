import { afterEach, describe, expect, it, vi } from "vitest";
import type { TextProvider } from "@/lib/ai/types";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import type { CrewRecorder } from "../crew";
import { vnDay } from "../episode-plan";
import { proposeTopics, runResearch, type CompetitorVideoRow, type FlaggedOutlier, type ResearchDeps, type ResearchProposal } from "./research-job";

const grokChatMock = vi.fn();
vi.mock("@/lib/ai/grok", () => ({ grokChat: (...args: unknown[]) => grokChatMock(...args) }));
vi.mock("@/lib/ai/grok-auth", () => ({
  withGrokAuth: (fn: (authJson: string) => unknown) => fn(process.env.GROK_AUTH_JSON ?? ""),
  saveGrokAuthRefresh: vi.fn(),
}));

/** Tay cầm `CrewRecorder` giả — ghi lại outcome đóng lượt (`done`/`skip`/`fail`), không chạm DB. */
function fakeRecorder() {
  const closed: { outcome: string; summary?: string; output?: unknown }[] = [];
  const recorder = {
    start: vi.fn(async () => ({
      done: vi.fn(async (o: { summary: string; output?: unknown }) => closed.push({ outcome: "done", summary: o.summary, output: o.output })),
      returned: vi.fn(async (reason: string) => closed.push({ outcome: "returned", summary: reason })),
      fail: vi.fn(async (e: unknown) => closed.push({ outcome: "fail", summary: e instanceof Error ? e.message : String(e) })),
      skip: vi.fn(async (reason: string) => closed.push({ outcome: "skip", summary: reason })),
    })),
  } as unknown as CrewRecorder;
  return { recorder, closed };
}

const PROPOSAL: ResearchProposal = {
  insight: "Đối thủ nổi vì hook 0–3s + tiêu đề giấu chi tiết.",
  proposals: [
    { title: "Tiêu đề A", topic: "Đề tài A" },
    { title: "Tiêu đề B", topic: "Đề tài B" },
    { title: "Tiêu đề C", topic: "Đề tài C" },
  ],
};

function video(id: string, views: number, publishedAt: Date): CompetitorVideoRow {
  return { videoId: id, title: `Video ${id}`, views, publishedAt };
}

/** Kênh `chuyen-doi` chỉ có 1 hạt giống (`tieu-ho-review`, `autoSave: true`) — đặt sẵn `saved: true` để test outlier không vướng nhánh tra hạt giống. */
const SAVED_SEED_STATE = { "tieu-ho-review": { channelId: "UC_competitor", lastAttemptDay: null, saved: true } };

function baseDeps(overrides: Partial<ResearchDeps> = {}): ResearchDeps {
  return {
    loadSeedStates: vi.fn(async () => structuredClone(SAVED_SEED_STATE)),
    saveSeedStates: vi.fn(async () => {}),
    publishCompetitorIds: vi.fn(async () => {}),
    resolveChannelIdFromVideo: vi.fn(async () => null),
    resolveChannelIdFromSearch: vi.fn(async () => null),
    recentUploads: vi.fn(async () => []),
    loadProcessedOutlierIds: vi.fn(async () => ({})),
    saveProcessedOutlierIds: vi.fn(async () => {}),
    proposeTopics: vi.fn(async () => PROPOSAL),
    recorder: fakeRecorder().recorder,
    ...overrides,
  };
}

const NOW = new Date("2026-12-02T00:00:00Z");
const PUBLISHED_3_DAYS_AGO = new Date(NOW.getTime() - 3 * 86_400_000);
const PUBLISHED_10_DAYS_AGO = new Date(NOW.getTime() - 10 * 86_400_000);
const PUBLISHED_30_DAYS_AGO = new Date(NOW.getTime() - 30 * 86_400_000);

describe("runResearch", () => {
  it("chưa tra được channelId đối thủ nào (hạt giống rỗng) → skip kèm lý do từng hạt giống, không gọi recentUploads", async () => {
    const { recorder, closed } = fakeRecorder();
    const deps = baseDeps({ loadSeedStates: vi.fn(async () => ({})), recorder });
    vi.setSystemTime(NOW);
    await runResearch({ channel: "lich-su", textProvider: {} as TextProvider, recorder, deps });
    vi.useRealTimers();
    expect(closed).toHaveLength(1);
    expect(closed[0].outcome).toBe("skip");
    expect(closed[0].summary).toMatch(/x3uzysRcHdc/);
    expect(closed[0].summary).toMatch(/旅順 1904/);
    expect(deps.recentUploads).not.toHaveBeenCalled();
  });

  it("có channelId nhưng không video nào outlier (median 10k, video 25k < 3x) → done, output rỗng, không gọi proposeTopics", async () => {
    const { recorder, closed } = fakeRecorder();
    const uploads = [...Array(14).keys()].map((i) => video(`old-${i}`, 10_000, PUBLISHED_30_DAYS_AGO));
    uploads.push(video("recent", 25_000, PUBLISHED_3_DAYS_AGO));
    const deps = baseDeps({ recentUploads: vi.fn(async () => uploads), recorder });
    vi.setSystemTime(NOW);
    await runResearch({ channel: "chuyen-doi", textProvider: {} as TextProvider, recorder, deps });
    vi.useRealTimers();
    expect(closed).toEqual([{ outcome: "done", summary: expect.stringContaining("Không có video outlier"), output: { outliers: [] } }]);
    expect(deps.proposeTopics).not.toHaveBeenCalled();
  });

  it("video outlier (median 10k, video 40k ≥3x) trong 7 ngày, chưa đề xuất trước → gọi proposeTopics, ghi done kèm outlier + đề xuất, đánh dấu đã xử lý", async () => {
    const { recorder, closed } = fakeRecorder();
    const uploads = [...Array(14).keys()].map((i) => video(`old-${i}`, 10_000, PUBLISHED_30_DAYS_AGO));
    uploads.push(video("recent", 40_000, PUBLISHED_3_DAYS_AGO));
    const deps = baseDeps({ recentUploads: vi.fn(async () => uploads), recorder });
    vi.setSystemTime(NOW);
    await runResearch({ channel: "chuyen-doi", textProvider: {} as TextProvider, recorder, deps });
    vi.useRealTimers();
    expect(deps.proposeTopics).toHaveBeenCalledTimes(1);
    expect(closed).toHaveLength(1);
    expect(closed[0].outcome).toBe("done");
    expect(closed[0].summary).toBe(PROPOSAL.insight);
    const output = closed[0].output as { outliers: { videoId: string }[]; proposal: ResearchProposal };
    expect(output.outliers).toHaveLength(1);
    expect(output.outliers[0].videoId).toBe("recent");
    expect(output.proposal).toEqual(PROPOSAL);
    expect(deps.saveProcessedOutlierIds).toHaveBeenCalledWith("chuyen-doi", { recent: NOW.toISOString() });
  });

  it("video outlier nhưng đăng ngoài 7 ngày → không tính, done output rỗng", async () => {
    const { recorder, closed } = fakeRecorder();
    const uploads = [...Array(14).keys()].map((i) => video(`old-${i}`, 10_000, PUBLISHED_30_DAYS_AGO));
    uploads.push(video("old-high", 40_000, PUBLISHED_30_DAYS_AGO));
    const deps = baseDeps({ recentUploads: vi.fn(async () => uploads), recorder });
    vi.setSystemTime(NOW);
    await runResearch({ channel: "chuyen-doi", textProvider: {} as TextProvider, recorder, deps });
    vi.useRealTimers();
    expect(closed[0].output).toEqual({ outliers: [] });
  });

  it("video outlier đã được đề xuất trong 7 ngày qua (chống lặp) → không gọi proposeTopics lại, done ghi rõ lý do bỏ", async () => {
    const { recorder, closed } = fakeRecorder();
    const uploads = [...Array(14).keys()].map((i) => video(`old-${i}`, 10_000, PUBLISHED_30_DAYS_AGO));
    uploads.push(video("recent", 40_000, PUBLISHED_3_DAYS_AGO));
    const deps = baseDeps({
      recentUploads: vi.fn(async () => uploads),
      loadProcessedOutlierIds: vi.fn(async () => ({ recent: PUBLISHED_3_DAYS_AGO.toISOString() })),
      recorder,
    });
    vi.setSystemTime(NOW);
    await runResearch({ channel: "chuyen-doi", textProvider: {} as TextProvider, recorder, deps });
    vi.useRealTimers();
    expect(deps.proposeTopics).not.toHaveBeenCalled();
    expect(closed[0].outcome).toBe("done");
    expect(closed[0].summary).toMatch(/đã đề xuất trong 7 ngày qua/);
    expect(closed[0].output).toEqual({ outliers: [] });
  });

  it("video outlier đã đề xuất nhưng QUÁ 7 ngày trước → vẫn đề xuất lại", async () => {
    const { recorder, closed } = fakeRecorder();
    const uploads = [...Array(14).keys()].map((i) => video(`old-${i}`, 10_000, PUBLISHED_30_DAYS_AGO));
    uploads.push(video("recent", 40_000, PUBLISHED_3_DAYS_AGO));
    const deps = baseDeps({
      recentUploads: vi.fn(async () => uploads),
      loadProcessedOutlierIds: vi.fn(async () => ({ recent: PUBLISHED_10_DAYS_AGO.toISOString() })),
      recorder,
    });
    vi.setSystemTime(NOW);
    await runResearch({ channel: "chuyen-doi", textProvider: {} as TextProvider, recorder, deps });
    vi.useRealTimers();
    expect(deps.proposeTopics).toHaveBeenCalledTimes(1);
    expect(closed[0].outcome).toBe("done");
  });

  it("chưa có hạt giống nào lưu, tra video (đáng tin) thành công → tự lưu + công bố, dùng ngay; tra search chưa ra → pending note", async () => {
    const { recorder, closed } = fakeRecorder();
    const deps = baseDeps({
      loadSeedStates: vi.fn(async () => ({})),
      resolveChannelIdFromVideo: vi.fn(async (_channel, videoId: string) => (videoId === "x3uzysRcHdc" ? "UC_thanh_pahm" : null)),
      resolveChannelIdFromSearch: vi.fn(async () => null),
      recorder,
    });
    vi.setSystemTime(NOW);
    await runResearch({ channel: "lich-su", textProvider: {} as TextProvider, recorder, deps });
    vi.useRealTimers();
    expect(deps.publishCompetitorIds).toHaveBeenCalledWith("lich-su", ["UC_thanh_pahm"]);
    const savedStatesCall = (deps.saveSeedStates as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(savedStatesCall[1]["thanh-pahm"]).toEqual({ channelId: "UC_thanh_pahm", lastAttemptDay: vnDay(NOW), saved: true });
    expect(savedStatesCall[1]["lu-thuan-1904"].saved).toBe(false);
    expect(closed[0].outcome).toBe("done"); // vẫn theo dõi được Thanh Pahm — không skip toàn lượt vì 1 hạt giống chưa ra
    expect(closed[0].summary).toMatch(/cần chủ kênh xác nhận/);
  });

  it("hạt giống search chưa ra, đã thử hôm nay rồi → KHÔNG gọi lại API search (chặn đốt quota lặp trong ngày)", async () => {
    const { recorder, closed } = fakeRecorder();
    const today = vnDay(NOW);
    const deps = baseDeps({
      loadSeedStates: vi.fn(async () => ({
        "thanh-pahm": { channelId: "UC_thanh_pahm", lastAttemptDay: today, saved: true },
        "lu-thuan-1904": { channelId: null, lastAttemptDay: today, saved: false },
      })),
      resolveChannelIdFromSearch: vi.fn(async () => "UC_bi_tra_ra_nhung_khong_duoc_goi"),
      recorder,
    });
    vi.setSystemTime(NOW);
    await runResearch({ channel: "lich-su", textProvider: {} as TextProvider, recorder, deps });
    vi.useRealTimers();
    expect(deps.resolveChannelIdFromSearch).not.toHaveBeenCalled();
    expect(closed[0].summary).toMatch(/cần chủ kênh xác nhận/);
  });

  it("đã lưu channelId của video seed rồi → không gọi lại resolveChannelIdFromVideo lượt sau", async () => {
    const { recorder } = fakeRecorder();
    const deps = baseDeps({
      loadSeedStates: vi.fn(async () => ({
        "thanh-pahm": { channelId: "UC_thanh_pahm", lastAttemptDay: "2026-11-01", saved: true },
        "lu-thuan-1904": { channelId: null, lastAttemptDay: null, saved: false },
      })),
      recorder,
    });
    vi.setSystemTime(NOW);
    await runResearch({ channel: "lich-su", textProvider: {} as TextProvider, recorder, deps });
    vi.useRealTimers();
    expect(deps.resolveChannelIdFromVideo).not.toHaveBeenCalled();
    expect(deps.publishCompetitorIds).toHaveBeenCalledWith("lich-su", ["UC_thanh_pahm"]);
  });

  it("proposeTopics ném lỗi → ghi fail, job tự đóng lượt (lỗi được bắt ở `main()` khi gọi thật)", async () => {
    const { recorder, closed } = fakeRecorder();
    const uploads = [...Array(14).keys()].map((i) => video(`old-${i}`, 10_000, PUBLISHED_30_DAYS_AGO));
    uploads.push(video("recent", 40_000, PUBLISHED_3_DAYS_AGO));
    const deps = baseDeps({
      recentUploads: vi.fn(async () => uploads),
      proposeTopics: vi.fn(async () => {
        throw new Error("AI dự phòng cũng lỗi");
      }),
      recorder,
    });
    vi.setSystemTime(NOW);
    await runResearch({ channel: "chuyen-doi", textProvider: {} as TextProvider, recorder, deps });
    vi.useRealTimers();
    expect(closed).toEqual([{ outcome: "fail", summary: "AI dự phòng cũng lỗi" }]);
  });
});

const FLAGGED: FlaggedOutlier[] = [{ videoId: "recent", title: "Video recent", views: 40_000, publishedAt: PUBLISHED_3_DAYS_AGO, channelId: "UC_competitor", channelMedian: 10_000 }];

describe("proposeTopics", () => {
  const originalAuthJson = process.env.GROK_AUTH_JSON;
  afterEach(() => {
    if (originalAuthJson === undefined) delete process.env.GROK_AUTH_JSON;
    else process.env.GROK_AUTH_JSON = originalAuthJson;
    grokChatMock.mockReset();
  });

  it("thiếu GROK_AUTH_JSON → gọi luôn AI dự phòng, không gọi grokChat", async () => {
    delete process.env.GROK_AUTH_JSON;
    const generateJson = vi.fn(async () => PROPOSAL);
    const result = await proposeTopics({ channel: "lich-su", outliers: FLAGGED, textProvider: { generateJson } as unknown as TextProvider });
    expect(grokChatMock).not.toHaveBeenCalled();
    expect(generateJson).toHaveBeenCalledTimes(1);
    expect(generateJson).toHaveBeenCalledWith(expect.objectContaining({ job: "researcher" }));
    expect(result).toEqual(PROPOSAL);
  });

  it("system/prompt lấy từ khoá kho prompt, dòng outlier theo khoá riêng", async () => {
    delete process.env.GROK_AUTH_JSON;
    const generateJson = vi.fn(async () => PROPOSAL);
    await proposeTopics({ channel: "lich-su", outliers: FLAGGED, textProvider: { generateJson } as unknown as TextProvider });
    const request = (generateJson.mock.calls[0] as unknown as [{ system: string; prompt: string }])[0];
    expect(request.system).toBe("[crew.research_system]");
    expect(request.prompt.startsWith("[crew.research_prompt] lich-su ")).toBe(true);
    expect(request.prompt).toContain("[crew.research_outlier_line] Video recent UC_competitor 40000 10000 4.0");
  });

  it("có GROK_AUTH_JSON, Grok trả JSON đúng khuôn → dùng kết quả Grok, không gọi AI dự phòng", async () => {
    process.env.GROK_AUTH_JSON = "fake-auth-json";
    grokChatMock.mockResolvedValue(JSON.stringify(PROPOSAL));
    const generateJson = vi.fn(async () => PROPOSAL);
    const result = await proposeTopics({ channel: "lich-su", outliers: FLAGGED, textProvider: { generateJson } as unknown as TextProvider });
    expect(grokChatMock).toHaveBeenCalledTimes(1);
    expect(generateJson).not.toHaveBeenCalled();
    expect(result).toEqual(PROPOSAL);
  });

  it("Grok hết lượt (QuotaExhaustedError) → lùi AI dự phòng", async () => {
    process.env.GROK_AUTH_JSON = "fake-auth-json";
    grokChatMock.mockRejectedValue(new QuotaExhaustedError("hết lượt Grok"));
    const generateJson = vi.fn(async () => PROPOSAL);
    const result = await proposeTopics({ channel: "lich-su", outliers: FLAGGED, textProvider: { generateJson } as unknown as TextProvider });
    expect(generateJson).toHaveBeenCalledTimes(1);
    expect(result).toEqual(PROPOSAL);
  });

  it("Grok trả văn bản không đúng khuôn JSON → lùi AI dự phòng (không ném lỗi ra ngoài)", async () => {
    process.env.GROK_AUTH_JSON = "fake-auth-json";
    grokChatMock.mockResolvedValue("đoạn văn không phải JSON");
    const generateJson = vi.fn(async () => PROPOSAL);
    const result = await proposeTopics({ channel: "lich-su", outliers: FLAGGED, textProvider: { generateJson } as unknown as TextProvider });
    expect(generateJson).toHaveBeenCalledTimes(1);
    expect(result).toEqual(PROPOSAL);
  });
});
