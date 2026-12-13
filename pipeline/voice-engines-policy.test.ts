import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MAX_VOICE_FAIL_STREAK, VoiceGiveUpError, VoiceUnavailableError, nextVoiceFailStreak, narrateWithEngines, voiceFailureOutcome,
} from "./voice-engines-policy";

const source = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
const engine = (name: string) => ({ name });

describe("narratorEngines: mọi kênh chỉ VieNeu (AC-5)", { timeout: 30_000 }, () => {
  afterEach(() => vi.unstubAllEnvs());

  it("chuyện đời, lịch sử và main đều [VieNeu], có IVOI_API_KEY cũng không thêm ivoi", async () => {
    vi.stubEnv("IVOI_API_KEY", "x");
    const { narratorEngines } = await import("./render");
    for (const pick of [{ life: true, history: false }, { life: false, history: true }, { life: false, history: false }]) {
      expect(narratorEngines({ ...pick, voice: "Algenib" }).map((e) => e.name)).toEqual(["VieNeu"]);
    }
  });

  it("TTS_ENGINE=ivoi tường minh vẫn cho ivoi (cảnh báo trả tiền); =gemini không còn bộ máy nào", async () => {
    vi.stubEnv("IVOI_API_KEY", "x");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { narratorEngines } = await import("./render");
    vi.stubEnv("TTS_ENGINE", "ivoi");
    expect(narratorEngines({ life: true, history: false, voice: "" }).map((e) => e.name)).toEqual(["ivoi"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("trả tiền"));
    vi.stubEnv("TTS_ENGINE", "gemini");
    expect(narratorEngines({ life: true, history: false, voice: "" })).toEqual([]);
    warn.mockRestore();
  });
});

describe("narrateWithEngines: hết bộ máy thì ném VoiceUnavailableError, không rơi cloud", () => {
  it("mọi bộ máy không dùng được => VoiceUnavailableError", async () => {
    const attempt = vi.fn(async () => { throw new VoiceUnavailableError("VieNeu hỏng"); });
    await expect(narrateWithEngines({ engines: [engine("VieNeu")], attempt })).rejects.toBeInstanceOf(VoiceUnavailableError);
  });

  it("không có bộ máy nào => VoiceUnavailableError", async () => {
    await expect(narrateWithEngines({ engines: [], attempt: async () => 1 })).rejects.toBeInstanceOf(VoiceUnavailableError);
  });

  it("bộ máy đầu hỏng thì thử bộ kế tiếp và trả đúng bộ đã đọc", async () => {
    const attempt = vi.fn(async (e: { name: string }) => {
      if (e.name === "VieNeu") throw new VoiceUnavailableError("hỏng");
      return `đọc bằng ${e.name}`;
    });
    const picked = await narrateWithEngines({ engines: [engine("VieNeu"), engine("ivoi")], attempt });
    expect(picked).toEqual({ engine: engine("ivoi"), result: "đọc bằng ivoi" });
  });

  it("lỗi khác (không phải bộ máy không dùng được) ném nguyên, không thử bộ kế", async () => {
    const boom = new Error("ffmpeg chết");
    const attempt = vi.fn(async () => { throw boom; });
    await expect(narrateWithEngines({ engines: [engine("a"), engine("b")], attempt })).rejects.toBe(boom);
    expect(attempt).toHaveBeenCalledTimes(1);
  });
});

describe("narrateHistory: kênh lịch sử không rơi Gemini", { timeout: 30_000 }, () => {
  it("VieNeu không dùng được => VoiceUnavailableError, không gọi speak/speakTurns", async () => {
    vi.resetModules();
    const speak = vi.fn(() => { throw new Error("không được gọi Gemini TTS"); });
    vi.doMock("./tts", () => ({ speak, speakTurns: speak }));
    vi.doMock("./render", () => ({
      narratorEngines: () => [{ name: "VieNeu", prefix: "vieneu-", narrator: "Thanh Bình", voices: {}, maxChars: 1000, natural: true }],
      narrate: async () => { throw new VoiceUnavailableError("VieNeu hỏng"); },
      prefetchNarration: () => null,
    }));
    const { narrateHistory } = await import("./history-render");
    await expect(narrateHistory("kịch bản", "dir", {})).rejects.toBeInstanceOf(VoiceUnavailableError);
    expect(speak).not.toHaveBeenCalled();
    vi.doUnmock("./tts");
    vi.doUnmock("./render");
  });
});

describe("voiceFailureOutcome: hàng chờ có trần", () => {
  it("lượt 1-2 => queued, không báo Telegram", () => {
    for (const streak of [1, 2]) expect(voiceFailureOutcome(streak)).toEqual({ status: "queued", needsOwner: false, notifyOwner: false });
  });

  it(`từ lượt ${MAX_VOICE_FAIL_STREAK} => failed + cần chủ kênh + Telegram`, () => {
    expect(MAX_VOICE_FAIL_STREAK).toBe(3);
    for (const streak of [3, 4]) expect(voiceFailureOutcome(streak)).toEqual({ status: "failed", needsOwner: true, notifyOwner: true });
  });

  it("đếm: lỗi -> ok -> lỗi -> lỗi vẫn queued (giọng thành công reset bộ đếm)", () => {
    let streak = 0;
    const outcomes: string[] = [];
    for (const voiceFailed of [true, false, true, true]) {
      streak = nextVoiceFailStreak(streak, voiceFailed);
      if (voiceFailed) outcomes.push(voiceFailureOutcome(streak).status);
    }
    expect(streak).toBe(2);
    expect(outcomes).toEqual(["queued", "queued", "queued"]);
  });

  it("3 lỗi liên tiếp => lượt thứ 3 là failed", () => {
    let streak = 0;
    const statuses = [true, true, true].map(() => voiceFailureOutcome((streak = nextVoiceFailStreak(streak, true))).status);
    expect(statuses).toEqual(["queued", "queued", "failed"]);
  });

  it("thiếu bộ đếm cũ (undefined) coi là 0", () => {
    expect(nextVoiceFailStreak(undefined, true)).toBe(1);
  });
});

describe("VoiceUnavailableError nối đủ chỗ queued + thoát (khoá tĩnh)", () => {
  it("lỗi không dùng được của VieNeu/ivoi đều là VoiceUnavailableError (không phải QuotaExhaustedError)", async () => {
    const { VieneuUnavailableError } = await import("./tts-vieneu");
    const { IvoiUnavailableError } = await import("./tts-ivoi");
    const { QuotaExhaustedError } = await import("@/lib/ai");
    expect(new VieneuUnavailableError("x")).toBeInstanceOf(VoiceUnavailableError);
    expect(new IvoiUnavailableError("x")).toBeInstanceOf(VoiceUnavailableError);
    expect(new VoiceUnavailableError("x")).not.toBeInstanceOf(QuotaExhaustedError);
    expect(new VoiceGiveUpError("x")).not.toBeInstanceOf(VoiceUnavailableError);
  });

  it("render.ts: retryable, bộ đếm, thoát mã 0 khi queued; reset bộ đếm khi giọng xong", () => {
    const render = source("./render.ts");
    expect(render).toMatch(/retryable = [^;]*voiceFail/);
    expect(render).toContain("voiceFailureOutcome");
    expect(render).toMatch(/e instanceof VoiceUnavailableError/);
    expect(render).toContain("voiceFailStreak: 0");
  });

  it("history-render.ts: requeue theo bộ đếm, reset khi giọng xong; không còn giọng Gemini", () => {
    const history = source("./history-render.ts");
    expect(history).toContain("voiceFailureOutcome");
    expect(history).toContain("voiceFailStreak: 0");
    expect(history).not.toContain("HISTORY_GEMINI_VOICE");
  });

  it("history-script.ts và daily.ts không coi hết giọng là lỗi/failure", () => {
    expect(source("./history-script.ts")).toContain("VoiceUnavailableError");
    expect(source("./daily.ts")).toContain("VoiceUnavailableError");
  });

  it("không còn nhánh đọc bằng Gemini TTS trong render.ts/history-render.ts", () => {
    for (const file of ["./render.ts", "./history-render.ts"]) {
      expect(source(file)).not.toMatch(/\bspeak\(|\bspeakTurns\(/);
    }
  });
});

describe("vieneuVoiceFor: tên giọng Gemini cũ quy về VieNeu", () => {
  it("giọng Gemini nam/nữ => người kể VieNeu mặc định; giọng đã có tiền tố giữ nguyên", async () => {
    const { vieneuVoiceFor, VIENEU_VOICE_FEMALE, VIENEU_VOICE_MALE } = await import("./tts-vieneu");
    expect(vieneuVoiceFor("Algenib")).toBe(`vieneu-${VIENEU_VOICE_MALE}`);
    expect(vieneuVoiceFor("Gacrux")).toBe(`vieneu-${VIENEU_VOICE_FEMALE}`);
    expect(vieneuVoiceFor("vieneu-Đức Trí")).toBe("vieneu-Đức Trí");
    expect(vieneuVoiceFor("ivoi-vi_male_x")).toBe("ivoi-vi_male_x");
  });
});
