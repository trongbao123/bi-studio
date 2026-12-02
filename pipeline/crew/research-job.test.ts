import { afterEach, describe, expect, it, vi } from "vitest";
import type { TextProvider } from "@/lib/ai/types";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import type { CrewRecorder } from "../crew";
import { proposeTopics, runResearch, type CompetitorVideoRow, type FlaggedOutlier, type ResearchDeps, type ResearchProposal } from "./research-job";

const grokChatMock = vi.fn();
vi.mock("@/lib/ai/grok", () => ({ grokChat: (...args: unknown[]) => grokChatMock(...args) }));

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

function baseDeps(overrides: Partial<ResearchDeps> = {}): ResearchDeps {
  return {
    loadCompetitorIds: vi.fn(async () => ["UC_competitor"]),
    saveCompetitorIds: vi.fn(async () => {}),
    resolveChannelIdFromVideo: vi.fn(async () => null),
    resolveChannelIdFromSearch: vi.fn(async () => null),
    recentUploads: vi.fn(async () => []),
    proposeTopics: vi.fn(async () => PROPOSAL),
    recorder: fakeRecorder().recorder,
    ...overrides,
  };
}

const NOW = new Date("2026-12-02T00:00:00Z");
const PUBLISHED_3_DAYS_AGO = new Date(NOW.getTime() - 3 * 86_400_000);
const PUBLISHED_30_DAYS_AGO = new Date(NOW.getTime() - 30 * 86_400_000);

describe("runResearch", () => {
  it("chưa tra được channelId đối thủ nào → skip, không gọi YouTube/AI", async () => {
    const { recorder, closed } = fakeRecorder();
    const deps = baseDeps({ loadCompetitorIds: vi.fn(async () => []), recorder });
    vi.setSystemTime(NOW);
    await runResearch({ channel: "chuyen-doi", textProvider: {} as TextProvider, recorder, deps });
    vi.useRealTimers();
    expect(closed).toEqual([{ outcome: "skip", summary: expect.stringContaining("Chưa tra được") }]);
    expect(deps.recentUploads).not.toHaveBeenCalled();
  });

  it("có channelId nhưng không video nào outlier (median 10k, video 25k < 3x) → done, output rỗng, không gọi proposeTopics", async () => {
    const { recorder, closed } = fakeRecorder();
    const uploads = [...Array(14).keys()].map((i) => video(`old-${i}`, 10_000, PUBLISHED_30_DAYS_AGO));
    uploads.push(video("recent", 25_000, PUBLISHED_3_DAYS_AGO));
    const deps = baseDeps({ recentUploads: vi.fn(async () => uploads), recorder });
    vi.setSystemTime(NOW);
    await runResearch({ channel: "lich-su", textProvider: {} as TextProvider, recorder, deps });
    vi.useRealTimers();
    expect(closed).toEqual([{ outcome: "done", summary: expect.stringContaining("Không có video outlier"), output: { outliers: [] } }]);
    expect(deps.proposeTopics).not.toHaveBeenCalled();
  });

  it("video outlier (median 10k, video 40k ≥3x) trong 7 ngày → gọi proposeTopics, ghi done kèm outlier + đề xuất", async () => {
    const { recorder, closed } = fakeRecorder();
    const uploads = [...Array(14).keys()].map((i) => video(`old-${i}`, 10_000, PUBLISHED_30_DAYS_AGO));
    uploads.push(video("recent", 40_000, PUBLISHED_3_DAYS_AGO));
    const deps = baseDeps({ recentUploads: vi.fn(async () => uploads), recorder });
    vi.setSystemTime(NOW);
    await runResearch({ channel: "lich-su", textProvider: {} as TextProvider, recorder, deps });
    vi.useRealTimers();
    expect(deps.proposeTopics).toHaveBeenCalledTimes(1);
    expect(closed).toHaveLength(1);
    expect(closed[0].outcome).toBe("done");
    expect(closed[0].summary).toBe(PROPOSAL.insight);
    const output = closed[0].output as { outliers: { videoId: string }[]; proposal: ResearchProposal };
    expect(output.outliers).toHaveLength(1);
    expect(output.outliers[0].videoId).toBe("recent");
    expect(output.proposal).toEqual(PROPOSAL);
  });

  it("video outlier nhưng đăng ngoài 7 ngày → không tính, done output rỗng", async () => {
    const { recorder, closed } = fakeRecorder();
    const uploads = [...Array(14).keys()].map((i) => video(`old-${i}`, 10_000, PUBLISHED_30_DAYS_AGO));
    uploads.push(video("old-high", 40_000, PUBLISHED_30_DAYS_AGO));
    const deps = baseDeps({ recentUploads: vi.fn(async () => uploads), recorder });
    vi.setSystemTime(NOW);
    await runResearch({ channel: "lich-su", textProvider: {} as TextProvider, recorder, deps });
    vi.useRealTimers();
    expect(closed[0].output).toEqual({ outliers: [] });
  });

  it("chưa có id lưu sẵn, tra bằng hạt giống (video/search) thành công → lưu lại cho lượt sau", async () => {
    const { recorder, closed } = fakeRecorder();
    const deps = baseDeps({
      loadCompetitorIds: vi.fn(async () => []),
      resolveChannelIdFromVideo: vi.fn(async () => "UC_thanh_pahm"),
      resolveChannelIdFromSearch: vi.fn(async () => "UC_lu_thuan"),
      recorder,
    });
    vi.setSystemTime(NOW);
    await runResearch({ channel: "lich-su", textProvider: {} as TextProvider, recorder, deps });
    vi.useRealTimers();
    expect(deps.saveCompetitorIds).toHaveBeenCalledWith("lich-su", ["UC_thanh_pahm", "UC_lu_thuan"]);
    expect(closed[0].outcome).toBe("done");
  });

  it("tra hạt giống thất bại hết (0 kênh) → skip, không ném lỗi, không lưu", async () => {
    const { recorder, closed } = fakeRecorder();
    const deps = baseDeps({
      loadCompetitorIds: vi.fn(async () => []),
      resolveChannelIdFromVideo: vi.fn(async () => null),
      resolveChannelIdFromSearch: vi.fn(async () => null),
      recorder,
    });
    vi.setSystemTime(NOW);
    await runResearch({ channel: "lich-su", textProvider: {} as TextProvider, recorder, deps });
    vi.useRealTimers();
    expect(closed[0].outcome).toBe("skip");
    expect(deps.saveCompetitorIds).not.toHaveBeenCalled();
  });

  it("proposeTopics ném lỗi → ghi fail, không làm job daily sập (lỗi được bắt ở `main()`, đây chỉ xác nhận job tự đóng lượt)", async () => {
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
    await runResearch({ channel: "lich-su", textProvider: {} as TextProvider, recorder, deps });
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
    expect(result).toEqual(PROPOSAL);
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
