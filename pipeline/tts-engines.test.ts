import { afterEach, describe, expect, it, vi } from "vitest";

// Nạp render.ts (nặng) có lúc quá 5 giây khi chạy cả bộ song song.
const load = () => import("./render");

describe("chọn bộ máy đọc", { timeout: 30_000 }, () => {
  afterEach(() => vi.unstubAllEnvs());

  it("chuyện đời: chỉ VieNeu (không ivoi dù có khoá); người dẫn luôn là ô male dù giọng cũ là nữ", async () => {
    vi.stubEnv("IVOI_API_KEY", "x");
    const { narratorEngines } = await load();
    const { LIFE_TTS_VOICE_FEMALE } = await import("@/lib/story/life");
    const male = narratorEngines({ life: true, history: false, voice: "Algenib" });
    expect(male.map((e) => e.name)).toEqual(["VieNeu"]);
    expect(male[0].narrator).toBe("Đức Trí");
    expect(narratorEngines({ life: true, history: false, voice: LIFE_TTS_VOICE_FEMALE })[0].narrator).toBe("Đức Trí");
  });

  it("người kể bộ đã chọn thắng hằng mặc định; ô không chọn giữ mặc định", async () => {
    const { narratorEngines } = await load();
    const narrators = { male: "Thái Sơn", history: "Đức Trí" };
    expect(narratorEngines({ life: true, history: false, voice: "Algenib", narrators })[0].narrator).toBe("Thái Sơn");
    expect(narratorEngines({ life: false, history: false, voice: "Gacrux", narrators })[0].narrator).toBe("Thục Đoan");
    expect(narratorEngines({ life: false, history: true, voice: "", narrators })[0].narrator).toBe("Đức Trí");
  });

  it("lịch sử: Thanh Bình", async () => {
    const { narratorEngines } = await load();
    expect(narratorEngines({ life: false, history: true, voice: "" })[0]).toMatchObject({ name: "VieNeu", narrator: "Thanh Bình" });
  });

  it("TTS_ENGINE=ivoi bỏ VieNeu; =gemini không còn bộ máy nào; truyện thường cũng đọc bằng VieNeu", async () => {
    vi.stubEnv("IVOI_API_KEY", "x");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { narratorEngines } = await load();
    vi.stubEnv("TTS_ENGINE", "ivoi");
    expect(narratorEngines({ life: true, history: false, voice: "" }).map((e) => e.name)).toEqual(["ivoi"]);
    vi.stubEnv("TTS_ENGINE", "gemini");
    expect(narratorEngines({ life: true, history: false, voice: "" })).toEqual([]);
    vi.stubEnv("TTS_ENGINE", "");
    expect(narratorEngines({ life: false, history: false, voice: "" }).map((e) => e.name)).toEqual(["VieNeu"]);
  });

  it("tên file giọng có dấu/khoảng trắng an toàn; tên cũ giữ nguyên (không mất cache)", async () => {
    const { fileSafe } = await load();
    expect(fileSafe("vieneu-Đức Trí")).toBe("vieneu-Duc_Tri");
    expect(fileSafe("ivoi-vi_male_ngocngan_ipa")).toBe("ivoi-vi_male_ngocngan_ipa");
    expect(fileSafe("Algenib")).toBe("Algenib");
  });
});

describe("giọng đọc của Short/compile/episode (narrate)", { timeout: 30_000 }, () => {
  afterEach(() => vi.unstubAllEnvs());

  it("mặc định quy giọng Gemini cũ về người kể VieNeu cùng giới", async () => {
    const { narrationVoiceFor } = await load();
    const { LIFE_TTS_VOICE_FEMALE } = await import("@/lib/story/life");
    expect(narrationVoiceFor("Algenib")).toBe("vieneu-Đức Trí");
    expect(narrationVoiceFor(LIFE_TTS_VOICE_FEMALE)).toBe("vieneu-Thục Đoan");
  });

  it("TTS_ENGINE=ivoi có khoá: quy về giọng ivoi cùng giới, giống narratorEngines", async () => {
    vi.stubEnv("IVOI_API_KEY", "x");
    vi.stubEnv("TTS_ENGINE", "ivoi");
    const { narrationVoiceFor } = await load();
    const { LIFE_TTS_VOICE_FEMALE } = await import("@/lib/story/life");
    expect(narrationVoiceFor("Algenib")).toBe("ivoi-vi_male_ngocngan_ipa");
    expect(narrationVoiceFor(LIFE_TTS_VOICE_FEMALE)).toBe("ivoi-vi_quynhanh_ipa");
  });

  it("giọng đã có tiền tố bộ máy giữ nguyên dù TTS_ENGINE=ivoi", async () => {
    vi.stubEnv("IVOI_API_KEY", "x");
    vi.stubEnv("TTS_ENGINE", "ivoi");
    const { narrationVoiceFor } = await load();
    expect(narrationVoiceFor("vieneu-Thái Sơn")).toBe("vieneu-Thái Sơn");
  });
});

describe("VieNeu phân vai chuyện đời", { timeout: 30_000 }, () => {
  it("VieNeu giữ giọng người kể đã chọn, phân giọng thoại; không nhấn nhá theo cảm xúc/thẻ (LIFE-VOICE-CLEAN AC-1/AC-2)", async () => {
    vi.stubEnv("IVOI_API_KEY", "x");
    const { narratorEngines } = await load();
    const [vieneu] = narratorEngines({ life: true, history: false, voice: "Algenib" });
    const { directedVoiceGroups } = await load();
    const groups = directedVoiceGroups({
      narrator: { gender: "male", age: 60 }, characters: [{ name: "Lan", gender: "female", age: 30 }],
      turns: [
        { speaker: "narrator", style: "sad", text: "Tôi nhìn tờ giấy. <long pause>" },
        { speaker: "Lan", style: "urgent", text: "Mẹ ơi!" },
      ],
    }, vieneu, "male");
    // Đổi người nói (narrator → Lan) → chỉ còn TURN_GAP (0,3s), không atempo/asetrate theo cảm xúc; thẻ <long pause> bị bỏ khỏi chữ đọc, không sinh lặng riêng.
    expect(groups?.[0][0]).toMatchObject({ voice: "vieneu-Đức Trí", pauseAfter: 0.3 });
    expect(groups?.[0][0]).not.toHaveProperty("speed");
    expect(groups?.[1][0]).toMatchObject({ voice: "vieneu-Ngọc Linh" });
    expect(groups?.[1][0]).not.toHaveProperty("speed");
    expect(vieneu.natural).toBe(true);
    vi.unstubAllEnvs();
  });
});

describe("ghi bộ máy đọc vào VideoMeta.ttsEngine", { timeout: 30_000 }, () => {
  it("VieNeu / ivoi / null (dữ liệu cũ) = gemini", async () => {
    const { ttsEngineId } = await load();
    expect(ttsEngineId({ name: "VieNeu" })).toBe("vieneu");
    expect(ttsEngineId({ name: "ivoi" })).toBe("ivoi");
    expect(ttsEngineId(null)).toBe("gemini");
  });
});
