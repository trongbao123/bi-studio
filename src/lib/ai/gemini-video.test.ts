import { afterEach, describe, expect, it } from "vitest";
import { geminiCliConfigured } from "./cli";
import { QuotaExhaustedError } from "./gemini";
import { defaultGeminiCli, qcWindows, QcShapeError, reviewVideoWindow, RouteUnavailableError } from "./gemini-video";

const savedEnv = { ...process.env };
afterEach(() => {
  process.env = { ...savedEnv };
});

describe("qcWindows", () => {
  it("video 5400 giây (90 phút) chia 9 cửa sổ phủ kín, không hở, không trùng", () => {
    const windows = qcWindows(5400);
    expect(windows).toHaveLength(9);
    expect(windows[0]).toEqual({ from: 0, to: 600 });
    expect(windows.at(-1)).toEqual({ from: 4800, to: 5400 });
    for (let i = 1; i < windows.length; i++) expect(windows[i].from).toBe(windows[i - 1].to);
  });

  it("video ngắn hơn một cửa sổ → đúng 1 cửa sổ bằng độ dài video", () => {
    expect(qcWindows(120)).toEqual([{ from: 0, to: 120 }]);
  });

  it("video dài vừa hết cửa sổ cuối (chia hết) → không thừa cửa sổ rỗng", () => {
    expect(qcWindows(1200)).toEqual([
      { from: 0, to: 600 },
      { from: 600, to: 1200 },
    ]);
  });

  it("cửa sổ tuỳ chỉnh ngắn hơn mặc định", () => {
    expect(qcWindows(250, 100)).toEqual([
      { from: 0, to: 100 },
      { from: 100, to: 200 },
      { from: 200, to: 250 },
    ]);
  });
});

const BASE_INPUT = { proxy: "/tmp/proxy.mp4", context: "Kênh lịch sử, giọng kể trầm.", routes: [{ provider: "gemini-cli" as const, model: "" }, { provider: "gemini" as const, model: "" }] };

const RAW_VERDICT = {
  scores: { visualMatch: 95, pacing: 100, characterConsistency: null, voice: 88, musicSfx: 0, retentionRisk: 70, subtitles: 100, technical: 90 },
  issues: [{ at: 12, until: 15, criterion: "pacing", severity: "major", note: "nhịp chậm", suggestion: "cắt bớt" }],
};

describe("reviewVideoWindow", () => {
  it("route 1 (gemini-cli) trả đúng → cộng window.from vào mốc giây, giữ điểm gốc, tiêu chí null giữ null", async () => {
    const deps = {
      geminiCli: async () => RAW_VERDICT,
    };
    const verdict = await reviewVideoWindow({ ...BASE_INPUT, window: { from: 600, to: 1200 } }, deps.geminiCli);
    expect(verdict.scores).toEqual({ visualMatch: 95, pacing: 100, characterConsistency: null, voice: 88, musicSfx: 0, retentionRisk: 70, subtitles: 100, technical: 90 });
    expect(verdict.issues).toEqual([{ at: 612, until: 615, criterion: "pacing", severity: "major", note: "nhịp chậm", suggestion: "cắt bớt" }]);
  });

  it("thử model CLI kế tiếp khi model đầu lỗi", async () => {
    const routes = [{ provider: "gemini-cli" as const, model: "first" }, { provider: "gemini-cli" as const, model: "second" }];
    const verdict = await reviewVideoWindow({ ...BASE_INPUT, routes, window: { from: 0, to: 600 } }, async ({ model }) => {
      if (model === "first") throw new Error("model không dùng được");
      return RAW_VERDICT;
    });
    expect(verdict.scores.visualMatch).toBe(95);
  });

  it("không dùng Files API khi cấu hình cũ còn route API và CLI hết lượt", async () => {
    const attemptedProviders: string[] = [];
    await expect(reviewVideoWindow({ ...BASE_INPUT, window: { from: 0, to: 600 } }, async ({ provider }) => {
      attemptedProviders.push(provider);
      throw new QuotaExhaustedError("CLI hết lượt");
    })).rejects.toBeInstanceOf(QuotaExhaustedError);
    expect(attemptedProviders).toEqual(["gemini-cli"]);
  });

  it("cấu hình chỉ có Gemini API → bỏ qua QC AI", async () => {
    const routes = [{ provider: "gemini" as const, model: "" }];
    await expect(reviewVideoWindow({ ...BASE_INPUT, routes, window: { from: 0, to: 600 } })).rejects.toBeInstanceOf(RouteUnavailableError);
  });

  it("có điểm 3 tiêu chí dựng bắt buộc, tiêu chí khác thiếu giữ null", async () => {
    const scores = { visualMatch: 80, pacing: 90, retentionRisk: 85 };
    const verdict = await reviewVideoWindow({ ...BASE_INPUT, window: { from: 0, to: 60 } }, async () => ({ scores, issues: [] }));
    expect(verdict.scores).toMatchObject({ ...scores, characterConsistency: null, musicSfx: null });
  });

  it.each(["visualMatch", "pacing", "retentionRisk"])("thiếu điểm %s thì chưa chấm đủ một cửa sổ", async criterion => {
    const scores = { ...RAW_VERDICT.scores, [criterion]: null };
    await expect(reviewVideoWindow({ ...BASE_INPUT, window: { from: 0, to: 60 } }, async () => ({ scores, issues: [] }))).rejects.toBeInstanceOf(QcShapeError);
  });

  it.each([
    { at: null }, { until: "4" }, { at: -2 }, { at: 61, until: 68 }, { until: 63 },
    { until: 12 }, { until: 4 }, { note: " " }, { suggestion: "" }, { severity: "unknown" }, { criterion: "unknown" },
  ])("lỗi sai mốc, nhãn hoặc thiếu thông tin sửa thì từ chối toàn bộ verdict (%j)", async override => {
    const issues = [{ ...RAW_VERDICT.issues[0], ...override }];
    await expect(reviewVideoWindow({ ...BASE_INPUT, window: { from: 0, to: 60 } }, async () => ({ scores: RAW_VERDICT.scores, issues }))).rejects.toBeInstanceOf(QcShapeError);
  });

  it.each([
    { scores: RAW_VERDICT.scores }, { scores: RAW_VERDICT.scores, issues: "none" },
    { scores: { ...RAW_VERDICT.scores, pacing: 150 }, issues: [] },
  ])("verdict sai hình dạng hoặc điểm ngoài thang không được tính coverage", async raw => {
    await expect(reviewVideoWindow({ ...BASE_INPUT, window: { from: 0, to: 60 } }, async () => raw)).rejects.toBeInstanceOf(QcShapeError);
  });

  it("CLI chưa đăng nhập → lỗi không sẵn sàng", async () => {
    delete process.env.GEMINI_OAUTH_CREDS;
    delete process.env.MATON_AGY_BIN;
    delete process.env.DATABASE_URL;
    delete process.env.DB_URL;
    // Máy chủ có thể đã đăng nhập Antigravity (MATON_AGY_BIN); test này giả định chưa đăng nhập nên phải tự gỡ.
    delete process.env.MATON_AGY_BIN;
    expect(geminiCliConfigured(), "test phải cô lập khỏi Antigravity/Gemini CLI thật của máy chạy").toBe(false);
    await expect(reviewVideoWindow({ ...BASE_INPUT, window: { from: 0, to: 600 } }, defaultGeminiCli))
      .rejects.toBeInstanceOf(RouteUnavailableError);
  });

  it("JSON rỗng/sai khuôn ([], {}, {\"result\":1}) → không phải verdict hợp lệ, route coi như lỗi (không ném QuotaExhaustedError)", async () => {
    for (const raw of [[], {}, { result: 1 }]) {
      const deps = {
        geminiCli: async () => raw,
      };
      const error = await reviewVideoWindow({ ...BASE_INPUT, window: { from: 0, to: 600 } }, deps.geminiCli).catch((e) => e);
      expect(error).toBeInstanceOf(QcShapeError);
      expect(error).not.toBeInstanceOf(QuotaExhaustedError);
    }
  });
});
