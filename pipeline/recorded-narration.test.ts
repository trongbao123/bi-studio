import { beforeEach, expect, it, vi } from "vitest";
import { loadRecordedNarration, narrationTextHash, recordedNarrationKey, restoreRecordedNarration } from "./recorded-narration";

const mocks = vi.hoisted(() => ({ rows: [] as { value: unknown }[], download: vi.fn(), ffmpeg: vi.fn(), duration: vi.fn() }));
vi.mock("@/db", () => ({ db: () => ({ select: () => ({ from: () => ({ where: async () => mocks.rows }) }) }) }));
vi.mock("./release", () => ({ downloadReleaseAsset: mocks.download }));
vi.mock("./ffmpeg", () => ({ ffmpeg: mocks.ffmpeg, duration: mocks.duration }));

const CONTENT = "Má mở không được con ơi.";
const RECORDING = {
  version: 1, textHash: narrationTextHash(CONTENT), audioAssetId: 88, seconds: 12, voice: "Mỹ Duyên",
  narrator: { gender: "female", age: 63 }, cues: [{ start: 0, end: 12, text: CONTENT }],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rows = [{ value: RECORDING }];
});

it("AC-1 [YC-1] đọc khai báo khớp chữ chương", async () => {
  expect(recordedNarrationKey(10108)).toBe("recorded_narration:10108");
  expect(await loadRecordedNarration({ videoId: 10108, content: `  ${CONTENT}\n` })).toEqual(RECORDING);
});

it("AC-5 [YC-1] không khai báo thì trả null", async () => {
  mocks.rows = [];
  expect(await loadRecordedNarration({ videoId: 10108, content: CONTENT })).toBeNull();
});

it("AC-3 [YC-1] chữ chương khác bản thu thì báo lỗi", async () => {
  await expect(loadRecordedNarration({ videoId: 10108, content: "Chữ khác." })).rejects.toThrow("Bản thu không khớp chữ chương");
});

it.each([
  ["không có phụ đề", []],
  ["phụ đề trống chữ", [{ start: 0, end: 12, text: " " }]],
  ["mốc lùi", [{ start: 5, end: 8, text: "a" }, { start: 2, end: 9, text: "b" }]],
  ["mốc vượt thời lượng", [{ start: 0, end: 13, text: "a" }]],
])("AC-3 [YC-1] khai báo hỏng (%s) thì báo lỗi, không coi như không có bản thu", async (_name, cues) => {
  mocks.rows = [{ value: { ...RECORDING, cues } }];
  await expect(loadRecordedNarration({ videoId: 10108, content: CONTENT })).rejects.toThrow("Khai báo bản thu");
});

it.each([[12.15, true], [11.7, false], [12.3, false], [0, false]])("AC-4 [YC-1] file dài %s giây so với khai báo 12 giây", async (seconds, isAccepted) => {
  mocks.duration.mockResolvedValue(seconds);
  const restored = restoreRecordedNarration({ recording: RECORDING as never, dir: "work" });

  if (isAccepted) {
    expect(await restored).toEqual({ audio: expect.stringContaining("narration.wav"), seconds: 12, cues: RECORDING.cues });
  } else {
    await expect(restored).rejects.toThrow("lệch thời lượng");
  }
  expect(mocks.download).toHaveBeenCalledWith(88, expect.any(String));
});
