import { afterEach, describe, expect, it } from "vitest";
import { QuotaExhaustedError } from "./gemini";
import { classifyGeminiApiError, defaultGeminiApi, defaultGeminiCli, qcWindows, QcShapeError, reviewVideoWindow, RouteUnavailableError, type GeminiVideoDeps } from "./gemini-video";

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
  scores: { visualMatch: 95, pacing: 150, characterConsistency: null, voice: 88, musicSfx: -10, retentionRisk: 70, subtitles: 100, technical: 90 },
  issues: [{ at: 12, until: 15, criterion: "pacing", severity: "major", note: "nhịp chậm", suggestion: "cắt bớt" }],
};

describe("reviewVideoWindow", () => {
  it("route 1 (gemini-cli) trả đúng → cộng window.from vào mốc giây, kẹp điểm [0,100], tiêu chí null giữ null", async () => {
    const deps: GeminiVideoDeps = {
      geminiCli: async () => RAW_VERDICT,
      geminiApi: async () => {
        throw new Error("không nên gọi route 2");
      },
    };
    const verdict = await reviewVideoWindow({ ...BASE_INPUT, window: { from: 600, to: 1200 } }, deps);
    expect(verdict.scores).toEqual({ visualMatch: 95, pacing: 100, characterConsistency: null, voice: 88, musicSfx: 0, retentionRisk: 70, subtitles: 100, technical: 90 });
    expect(verdict.issues).toEqual([{ at: 612, until: 615, criterion: "pacing", severity: "major", note: "nhịp chậm", suggestion: "cắt bớt" }]);
  });

  it("route 1 ném lỗi thường → dùng route 2", async () => {
    let apiCalled = false;
    const deps: GeminiVideoDeps = {
      geminiCli: async () => {
        throw new Error("CLI chưa đăng nhập");
      },
      geminiApi: async () => {
        apiCalled = true;
        return { scores: { visualMatch: 80 }, issues: [] };
      },
    };
    const verdict = await reviewVideoWindow({ ...BASE_INPUT, window: { from: 0, to: 600 } }, deps);
    expect(apiCalled).toBe(true);
    expect(verdict.scores.visualMatch).toBe(80);
  });

  it("mọi route đều hết quota → ném QuotaExhaustedError", async () => {
    const deps: GeminiVideoDeps = {
      geminiCli: async () => {
        throw new QuotaExhaustedError("gemini-cli hết lượt");
      },
      geminiApi: async () => {
        throw new QuotaExhaustedError("gemini API hết lượt");
      },
    };
    await expect(reviewVideoWindow({ ...BASE_INPUT, window: { from: 0, to: 600 } }, deps)).rejects.toBeInstanceOf(QuotaExhaustedError);
  });

  it("tiêu chí thiếu trong JSON trả về → null (không mặc định về 0)", async () => {
    // visualMatch có giá trị — còn lại thiếu — để không rơi vào ca "rỗng toàn bộ" (QcShapeError, xem test riêng).
    const deps: GeminiVideoDeps = {
      geminiCli: async () => ({ scores: { visualMatch: 80 }, issues: [] }),
      geminiApi: async () => ({ scores: { visualMatch: 80 }, issues: [] }),
    };
    const verdict = await reviewVideoWindow({ ...BASE_INPUT, window: { from: 0, to: 600 } }, deps);
    expect(verdict.scores).toEqual({
      visualMatch: 80,
      pacing: null,
      characterConsistency: null,
      voice: null,
      musicSfx: null,
      retentionRisk: null,
      subtitles: null,
      technical: null,
    });
  });

  it("mốc issue ngoài cửa sổ (vd AI lẫn mốc của cửa sổ khác) → bỏ cả issue, không kẹp", async () => {
    const deps: GeminiVideoDeps = {
      geminiCli: async () => ({ scores: { visualMatch: 80 }, issues: [{ at: 700, until: 710, criterion: "pacing", severity: "major", note: "a", suggestion: "b" }] }),
      geminiApi: async () => {
        throw new Error("không nên gọi");
      },
    };
    const verdict = await reviewVideoWindow({ ...BASE_INPUT, window: { from: 0, to: 600 } }, deps);
    expect(verdict.issues).toEqual([]);
  });

  it("until < at (Gemini ghi nhầm chiều) → kẹp until lên = at, GIỮ issue (lựa chọn đã chốt, xem comment issueOf)", async () => {
    const deps: GeminiVideoDeps = {
      geminiCli: async () => ({ scores: { visualMatch: 80 }, issues: [{ at: 50, until: 10, criterion: "pacing", severity: "minor", note: "a", suggestion: "b" }] }),
      geminiApi: async () => {
        throw new Error("không nên gọi");
      },
    };
    const verdict = await reviewVideoWindow({ ...BASE_INPUT, window: { from: 0, to: 600 } }, deps);
    expect(verdict.issues).toEqual([{ at: 50, until: 50, criterion: "pacing", severity: "minor", note: "a", suggestion: "b" }]);
  });

  it("issue có criterion lạ hoặc mốc không phải số → bỏ issue đó, không ném", async () => {
    const deps: GeminiVideoDeps = {
      geminiCli: async () => ({
        scores: {},
        issues: [
          { at: 1, until: 2, criterion: "khong-ton-tai", severity: "major", note: "a", suggestion: "b" },
          { at: "x", until: 2, criterion: "pacing", severity: "major", note: "a", suggestion: "b" },
          { at: 3, until: 4, criterion: "voice", severity: "lạ", note: "ok", suggestion: "ok" },
        ],
      }),
      geminiApi: async () => {
        throw new Error("không nên gọi");
      },
    };
    const verdict = await reviewVideoWindow({ ...BASE_INPUT, window: { from: 0, to: 600 } }, deps);
    expect(verdict.issues).toEqual([{ at: 3, until: 4, criterion: "voice", severity: "minor", note: "ok", suggestion: "ok" }]);
  });

  it("CLI chưa sẵn sàng (chưa đăng nhập/không có CLI) không tính là một lần thử — chỉ route API hết quota vẫn ném QuotaExhaustedError", async () => {
    delete process.env.GEMINI_OAUTH_CREDS;
    const deps: GeminiVideoDeps = {
      geminiCli: defaultGeminiCli, // thật — trên máy test không có CLI/chưa đăng nhập → RouteUnavailableError, không tính
      geminiApi: async () => {
        throw new QuotaExhaustedError("gemini API hết lượt");
      },
    };
    await expect(reviewVideoWindow({ ...BASE_INPUT, window: { from: 0, to: 600 } }, deps)).rejects.toBeInstanceOf(QuotaExhaustedError);
  });

  it("chỉ có route chưa sẵn sàng, không route nào thử được → ném lỗi route đó (không phải QuotaExhaustedError)", async () => {
    delete process.env.GEMINI_OAUTH_CREDS;
    delete process.env.GEMINI_API_KEY;
    const deps: GeminiVideoDeps = { geminiCli: defaultGeminiCli, geminiApi: defaultGeminiApi };
    const error = await reviewVideoWindow({ ...BASE_INPUT, window: { from: 0, to: 600 } }, deps).catch((e) => e);
    expect(error).toBeInstanceOf(RouteUnavailableError);
    expect(error).not.toBeInstanceOf(QuotaExhaustedError);
  });

  it("JSON rỗng/sai khuôn ([], {}, {\"result\":1}) → không phải verdict hợp lệ, route coi như lỗi (không ném QuotaExhaustedError)", async () => {
    for (const raw of [[], {}, { result: 1 }]) {
      const deps: GeminiVideoDeps = {
        geminiCli: async () => raw,
        geminiApi: async () => raw,
      };
      const error = await reviewVideoWindow({ ...BASE_INPUT, window: { from: 0, to: 600 } }, deps).catch((e) => e);
      expect(error).toBeInstanceOf(QcShapeError);
      expect(error).not.toBeInstanceOf(QuotaExhaustedError);
    }
  });
});

describe("classifyGeminiApiError", () => {
  it("429 / RESOURCE_EXHAUSTED → QuotaExhaustedError", () => {
    expect(classifyGeminiApiError(new Error("429 Too Many Requests"))).toBeInstanceOf(QuotaExhaustedError);
    expect(classifyGeminiApiError(new Error("RESOURCE_EXHAUSTED: quota exceeded for model"))).toBeInstanceOf(QuotaExhaustedError);
  });

  it("lỗi khác giữ nguyên, không quy nhầm thành hết quota", () => {
    const original = new Error("500 internal error");
    expect(classifyGeminiApiError(original)).toBe(original);
  });
});

it("không gọi Files API dù cấu hình cũ còn route Gemini API", async () => {
  const cliError = new QuotaExhaustedError("CLI hết lượt");
  let apiCalls = 0;
  await expect(reviewVideoWindow({ ...BASE_INPUT, window: { from: 0, to: 600 } }, {
    geminiCli: async () => { throw cliError; },
    geminiApi: async () => { apiCalls += 1; return RAW_VERDICT; },
  })).rejects.toBeInstanceOf(QuotaExhaustedError);
  expect(apiCalls).toBe(0);
});
