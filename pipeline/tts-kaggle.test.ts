import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const kaggle = vi.hoisted(() => ({
  createDataset: vi.fn(),
  deleteDataset: vi.fn(),
  downloadTo: vi.fn(),
  gpuQuota: vi.fn(),
  kernelOutput: vi.fn(),
  pushKernel: vi.fn(),
  recordGpuUsage: vi.fn(),
  waitKernel: vi.fn(),
}));
vi.mock("./kaggle", () => ({
  ...kaggle,
  kaggleAuth: () => ({ username: "u", token: "t" }),
  KERNEL_TIMEOUT_MINUTES: 60,
  queueTimeoutNotice: (minutes: number, fallback: string) => `Kaggle chưa cấp GPU sau ${minutes} phút — lùi về ${fallback}`,
}));
const probe = vi.hoisted(() => ({ duration: vi.fn() }));
vi.mock("./ffmpeg", () => probe);

import { alignedCues, alignTextsHash, chunksOf, estimateGpuMinutes, finishKaggleTts, kaggleTtsEngine, kernelTimeoutMinutes, matchesAlignFingerprint, plausibleSeconds, prefetchKaggleTts, quotaAllows, startKaggleTts, ttsHost } from "./tts-kaggle";
import { markTts } from "./tts-cache";

const VOICE = "vieneu-Đức Trí";
const NARRATOR = "Đức Trí";
/** ~12.000 ký tự → 3+ đoạn (trần 4.000 ký tự/đoạn). */
const TEXT = Array.from({ length: 220 }, (_, n) => `Đây là câu số ${n} của truyện, đủ dài để gom vào một đoạn đọc.`).join(" ");

let dir: string;
const request = (gpu = true) => ({ text: TEXT, dir, voice: VOICE, narrator: NARRATOR, gpu });

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "tts-kaggle-"));
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  kaggle.createDataset.mockResolvedValue(undefined);
  kaggle.pushKernel.mockResolvedValue("https://www.kaggle.com/code/u/mts-tts-run-x");
  kaggle.gpuQuota.mockResolvedValue({ usedSeconds: 0, totalSeconds: 108_000 });
  kaggle.waitKernel.mockResolvedValue({ phase: "done", message: "" });
  kaggle.downloadTo.mockImplementation(async (_url: string, file: string) => writeFile(file, "RIFF"));
  probe.duration.mockImplementation(async () => 250);
});
afterEach(() => {
  vi.restoreAllMocks();
  Object.values(kaggle).forEach((m) => m.mockReset());
});

/** Chờ qua một mili giây để slug kernel (dựng từ `Date.now()`) khác lần đẩy trước. */
const CLOCK_TICK_MS = 5;

describe("TTS_HOST", () => {
  it("chỉ nhận kaggle / kaggle-cpu; còn lại là local", () => {
    expect(ttsHost({ TTS_HOST: "kaggle" })).toBe("kaggle");
    expect(ttsHost({ TTS_HOST: " Kaggle-CPU " })).toBe("kaggle-cpu");
    expect(ttsHost({ TTS_HOST: "" })).toBe("local");
    expect(ttsHost({ TTS_HOST: "oracle" })).toBe("local");
    expect(ttsHost({})).toBe("local");
  });

  it("chỉ prefetch khi bộ máy đầu là VieNeu đọc liền mạch", () => {
    const vieneu = { name: "VieNeu", natural: true };
    expect(kaggleTtsEngine([vieneu, { name: "ivoi" }], "kaggle")).toBe(vieneu);
    expect(kaggleTtsEngine([vieneu], "local")).toBeNull();
    expect(kaggleTtsEngine([{ name: "ivoi" }], "kaggle")).toBeNull();
    expect(kaggleTtsEngine([], "kaggle-cpu")).toBeNull();
  });
});

describe("ước tính + quota", () => {
  it("69.000 ký tự (~90 phút) ≈ 18 phút GPU; CPU cần hạn kernel dài hơn GPU", () => {
    expect(estimateGpuMinutes(69_000)).toBe(18);
    expect(kernelTimeoutMinutes(69_000, true)).toBe(60);
    expect(kernelTimeoutMinutes(69_000, false)).toBeGreaterThan(120);
    expect(kernelTimeoutMinutes(69_000, false)).toBeLessThanOrEqual(540);
  });

  it("quota còn < 1,5× ước tính thì không đẩy; không biết quota thì vẫn đẩy", () => {
    const quota = (remainingMinutes: number) => ({ usedSeconds: 108_000 - remainingMinutes * 60, totalSeconds: 108_000 });
    expect(quotaAllows(quota(25), 17)).toBe(false);
    expect(quotaAllows(quota(26), 17)).toBe(true);
    expect(quotaAllows(null, 17)).toBe(true);
  });

  it("file tải về quá ngắn/quá dài so với số ký tự là hỏng", () => {
    expect(plausibleSeconds(312, 4000)).toBe(true);
    expect(plausibleSeconds(2, 4000)).toBe(false);
    expect(plausibleSeconds(4000, 4000)).toBe(false);
  });
});

describe("startKaggleTts", () => {
  it("đặt tên file cache đúng như narrate() (tts-<giọng không dấu>-NNN.wav)", () => {
    const chunks = chunksOf({ text: TEXT, dir, voice: VOICE });
    expect(chunks.length).toBeGreaterThanOrEqual(3);
    expect(path.basename(chunks[1].file)).toBe("tts-vieneu-Duc_Tri-001.wav");
  });

  it("chỉ đẩy đoạn CHƯA cache, giọng/chỉ số nằm trong JSON, kernel GPU; ghi session", async () => {
    const [first, second] = chunksOf({ text: TEXT, dir, voice: VOICE });
    await writeFile(first.file, "RIFF");
    await markTts(first.file, first.text);
    await writeFile(second.file, "RIFF"); // chưa có dấu văn bản → coi là cache cũ, giữ nguyên (cùng luật dropStaleTts)
    let jobs: { voice: string; device: string; items: { i: number }[] } | null = null;
    kaggle.createDataset.mockImplementation(async (_a, o: { files: { name: string; path: string }[] }) => {
      jobs = JSON.parse(await readFile(o.files.find((f) => f.name === "jobs.json")!.path, "utf8"));
    });

    const session = await startKaggleTts(request());

    expect(session).not.toBeNull();
    expect(jobs).toMatchObject({ voice: NARRATOR, device: "cuda" });
    expect(jobs!.items.map((x) => x.i)).not.toContain(0);
    expect(jobs!.items.map((x) => x.i)).not.toContain(1);
    expect(kaggle.pushKernel).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ gpu: true }));
    expect(session!.indices).toEqual(jobs!.items.map((x) => x.i));
    expect(existsSync(path.join(dir, "kaggle-tts.json"))).toBe(true);
  });

  it("đoạn cache có văn bản cũ khác thì xoá (cả bản -x1.2) và nhờ Kaggle đọc lại", async () => {
    const [first] = chunksOf({ text: TEXT, dir, voice: VOICE });
    const fast = first.file.replace(/\.wav$/, "-x1.2.wav");
    await writeFile(first.file, "old");
    await writeFile(fast, "old");
    await markTts(first.file, "văn bản cũ");

    const session = await startKaggleTts(request());

    expect(session!.indices).toContain(0);
    expect(existsSync(first.file)).toBe(false);
    expect(existsSync(fast)).toBe(false);
  });

  it("chạy lại khi phiên đang chờ thì dùng lại kernel, KHÔNG đẩy mới", async () => {
    const first = await startKaggleTts(request());
    const again = await startKaggleTts(request());
    expect(again?.kernelSlug).toBe(first?.kernelSlug);
    expect(kaggle.createDataset).toHaveBeenCalledTimes(1);
    expect(kaggle.pushKernel).toHaveBeenCalledTimes(1);
  });

  it("vòng 1 review: phiên 'expired' (hàng chờ GPU quá hạn, kernel đã bị xoá) KHÔNG được dùng lại — đẩy kernel mới", async () => {
    const first = await startKaggleTts(request());
    await writeFile(path.join(dir, "kaggle-tts.json"), JSON.stringify({ ...first, state: "expired" }));
    kaggle.pushKernel.mockResolvedValue("https://www.kaggle.com/code/u/mts-tts-run-y");
    await new Promise(resolve => setTimeout(resolve, CLOCK_TICK_MS));

    const again = await startKaggleTts(request());

    expect(again?.kernelSlug).not.toBe(first?.kernelSlug);
    expect(kaggle.pushKernel).toHaveBeenCalledTimes(2);
  });

  it("quota GPU không đủ thì không đẩy, trả null", async () => {
    kaggle.gpuQuota.mockResolvedValue({ usedSeconds: 107_900, totalSeconds: 108_000 });
    expect(await startKaggleTts(request())).toBeNull();
    expect(kaggle.createDataset).not.toHaveBeenCalled();
  });

  it("kaggle-cpu không kiểm quota GPU và đẩy kernel không GPU", async () => {
    kaggle.gpuQuota.mockResolvedValue({ usedSeconds: 108_000, totalSeconds: 108_000 });
    await startKaggleTts(request(false));
    expect(kaggle.gpuQuota).not.toHaveBeenCalled();
    expect(kaggle.pushKernel).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ gpu: false }));
  });

  it("lỗi Kaggle không ném: trả null và dọn dataset", async () => {
    kaggle.pushKernel.mockRejectedValue(new Error("Kaggle kernels/push 500"));
    await expect(startKaggleTts(request())).resolves.toBeNull();
    expect(kaggle.deleteDataset).toHaveBeenCalled();
  });
});

describe("finishKaggleTts", () => {
  const outputFor = (indices: number[]) => ({ files: indices.map((i) => ({ fileName: `tts-${String(i).padStart(3, "0")}.wav`, url: `https://k/${i}` })), log: "" });

  it("tải về đúng tên cache + markTts + ghi giờ GPU; dọn dataset", async () => {
    const session = (await startKaggleTts(request()))!;
    kaggle.kernelOutput.mockResolvedValue(outputFor(session.indices));

    const outcome = await finishKaggleTts({ ...request(), session });

    expect(outcome).toMatchObject({ downloaded: session.indices.length, requested: session.indices.length, reason: null });
    for (const chunk of chunksOf({ text: TEXT, dir, voice: VOICE })) {
      expect(existsSync(chunk.file)).toBe(true);
      expect(await readFile(`${chunk.file}.txt`, "utf8")).toBe(chunk.text);
    }
    expect(kaggle.recordGpuUsage).toHaveBeenCalledTimes(1);
    expect(kaggle.recordGpuUsage).toHaveBeenCalledWith(expect.any(Number), undefined, "voice");
    expect(kaggle.deleteDataset).toHaveBeenCalled();
    expect(JSON.parse(await readFile(path.join(dir, "kaggle-tts.json"), "utf8")).state).toBe("done");
  });

  it("thử lại đúng một lần trên GPU khi Kaggle hủy trước khi trả audio", async () => {
    kaggle.waitKernel.mockResolvedValue({ phase: "failed", message: "cancelAcknowledged", cancelled: true });
    kaggle.kernelOutput.mockResolvedValue({ files: [], log: "" });
    const result = await prefetchKaggleTts(request(), "kaggle").join();
    expect(kaggle.pushKernel).toHaveBeenCalledTimes(2);
    expect(result?.reason).toContain("cancelAcknowledged");
  });

  it("kernel chết dở: lấy đoạn đã xong, báo thiếu đoạn còn lại, không ném", async () => {
    const session = (await startKaggleTts(request()))!;
    kaggle.waitKernel.mockResolvedValue({ phase: "failed", message: "OOM" });
    kaggle.kernelOutput.mockResolvedValue(outputFor(session.indices.slice(0, 1)));

    const outcome = await finishKaggleTts({ ...request(), session });

    expect(outcome.downloaded).toBe(1);
    expect(outcome.reason).toContain("thiếu");
    expect(existsSync(chunksOf({ text: TEXT, dir, voice: VOICE })[session.indices[1]].file)).toBe(false);
  });

  it("file có độ dài bất thường bị bỏ (narrate() sẽ đọc local) và không để lại file dở", async () => {
    const session = (await startKaggleTts(request()))!;
    kaggle.kernelOutput.mockResolvedValue(outputFor(session.indices));
    probe.duration.mockResolvedValue(1);

    const outcome = await finishKaggleTts({ ...request(), session });

    expect(outcome.downloaded).toBe(0);
    const [first] = chunksOf({ text: TEXT, dir, voice: VOICE });
    expect(existsSync(first.file)).toBe(false);
    expect(existsSync(`${first.file}.kaggle.wav`)).toBe(false);
  });

  it("quá hạn chờ hoặc Kaggle ném lỗi thì trả lý do, không ném", async () => {
    const session = (await startKaggleTts(request()))!;
    kaggle.waitKernel.mockResolvedValue({ phase: "timeout", message: "" });
    expect((await finishKaggleTts({ ...request(), session })).reason).toContain("quá hạn");
    kaggle.waitKernel.mockRejectedValue(new Error("mạng"));
    expect((await finishKaggleTts({ ...request(), session })).reason).toContain("mạng");
  });

  it("AC-1/AC-4: hàng chờ GPU quá hạn (waitKernel trả queue-timeout) → không tải gì, lý do nêu rõ số phút (narrate() sẽ đọc local)", async () => {
    const session = (await startKaggleTts(request()))!;
    kaggle.waitKernel.mockResolvedValue({ phase: "queue-timeout", message: "", queueMinutes: 15 });
    const outcome = await finishKaggleTts({ ...request(), session });
    expect(outcome.downloaded).toBe(0);
    expect(outcome.reason).toBe("Kaggle chưa cấp GPU sau 15 phút — lùi về đọc local");
    expect(kaggle.downloadTo).not.toHaveBeenCalled();
  });

  it("vòng 1 review: queue-timeout ghi session state 'expired' (kernel đã bị waitKernel xoá, KHÔNG để 'pending')", async () => {
    const session = (await startKaggleTts(request()))!;
    kaggle.waitKernel.mockResolvedValue({ phase: "queue-timeout", message: "", queueMinutes: 15 });
    await finishKaggleTts({ ...request(), session });
    expect(JSON.parse(await readFile(path.join(dir, "kaggle-tts.json"), "utf8")).state).toBe("expired");
    expect(kaggle.deleteDataset).toHaveBeenCalledWith(expect.anything(), session.datasetSlug);
  });

  it("session.gpu truyền đúng cho waitKernel (kernel CPU không chịu hạn hàng chờ)", async () => {
    const session = (await startKaggleTts(request(false)))!;
    await finishKaggleTts({ ...request(false), session });
    expect(kaggle.waitKernel).toHaveBeenCalledWith(expect.anything(), session.kernelSlug, expect.objectContaining({ gpu: false }));
  });

  it("prefetch: join nhiều lần chỉ chờ/tải một lần", async () => {
    kaggle.kernelOutput.mockImplementation(async () => outputFor([0, 1, 2, 3, 4, 5]));
    const { text, dir: d, voice, narrator } = request();
    const prefetch = prefetchKaggleTts({ text, dir: d, voice, narrator }, "kaggle");
    const [a, b] = await Promise.all([prefetch.join(), prefetch.join()]);
    expect(a).toBe(b);
    expect(kaggle.waitKernel).toHaveBeenCalledTimes(1);
  });

  it("align=true + kernel có align.json → tải về dir/align.json", async () => {
    const session = (await startKaggleTts({ ...request(), align: true }))!;
    const envelope = { voice: VOICE, textsHash: "h", chunks: 1, cues: [{ start: 0, end: 1.2, text: "xin chào" }] };
    kaggle.kernelOutput.mockResolvedValue({ files: [...outputFor(session.indices).files, { fileName: "align.json", url: "https://k/align" }], log: "" });
    kaggle.downloadTo.mockImplementation(async (url: string, file: string) => writeFile(file, url.endsWith("/align") ? JSON.stringify(envelope) : "RIFF"));

    const outcome = await finishKaggleTts({ ...request(), align: true, session });

    expect(outcome.alignmentDownloaded).toBe(true);
    expect(await alignedCues(dir)).toEqual(envelope);
  });

  it("một phần WAV thiếu thì giữ nguyên phụ đề cũ dù kernel có align.json", async () => {
    const session = (await startKaggleTts({ ...request(), align: true }))!;
    kaggle.kernelOutput.mockResolvedValue({
      files: [...outputFor(session.indices.slice(1)).files, { fileName: "align.json", url: "https://k/align" }],
      log: "",
    });

    const outcome = await finishKaggleTts({ ...request(), align: true, session });

    expect(outcome.alignmentDownloaded).toBeUndefined();
    expect(await alignedCues(dir)).toBeNull();
  });

  it("align=true nhưng kernel không ghi align.json → không tạo file, alignedCues trả null", async () => {
    const session = (await startKaggleTts({ ...request(), align: true }))!;
    kaggle.kernelOutput.mockResolvedValue(outputFor(session.indices));

    await finishKaggleTts({ ...request(), align: true, session });

    expect(await alignedCues(dir)).toBeNull();
  });
});

describe("alignedCues", () => {
  it("thiếu file align.json → null (giữ mốc silencedetect)", async () => {
    expect(await alignedCues(dir)).toBeNull();
  });

  it("file hỏng (không phải envelope {voice,textsHash,chunks,cues}) → null, không ném", async () => {
    await writeFile(path.join(dir, "align.json"), '{"not":"an envelope"}');
    expect(await alignedCues(dir)).toBeNull();

    await writeFile(path.join(dir, "align.json"), JSON.stringify([{ start: 0, end: 1, text: "mảng trần (định dạng cũ)" }]));
    expect(await alignedCues(dir)).toBeNull();
  });

  it("file hợp lệ → trả đúng envelope (vân tay + cues)", async () => {
    const envelope = { voice: VOICE, textsHash: "deadbeef", chunks: 2, cues: [{ start: 0, end: 1.5, text: "câu một" }, { start: 1.5, end: 3, text: "câu hai" }] };
    await writeFile(path.join(dir, "align.json"), JSON.stringify(envelope));
    expect(await alignedCues(dir)).toEqual(envelope);
  });
});

describe("alignTextsHash / matchesAlignFingerprint", () => {
  it("cùng danh sách văn bản (đúng thứ tự) → cùng khoá; đổi thứ tự/nội dung → khoá khác", () => {
    expect(alignTextsHash(["a", "b"])).toBe(alignTextsHash(["a", "b"]));
    expect(alignTextsHash(["a", "b"])).not.toBe(alignTextsHash(["b", "a"]));
    expect(alignTextsHash(["a", "b"])).not.toBe(alignTextsHash(["a", "c"]));
  });

  it("khớp cả giọng + số đoạn + khoá văn bản → true", () => {
    const chunkTexts = ["câu một", "câu hai"];
    const file = { voice: VOICE, textsHash: alignTextsHash(chunkTexts), chunks: chunkTexts.length, cues: [] };
    expect(matchesAlignFingerprint(file, { voice: VOICE, chunkTexts })).toBe(true);
  });

  it("sai giọng, thiếu đoạn (coverage), hoặc văn bản đổi (khoá lệch) → false; null → false", () => {
    const chunkTexts = ["câu một", "câu hai"];
    const file = { voice: VOICE, textsHash: alignTextsHash(chunkTexts), chunks: chunkTexts.length, cues: [] };
    expect(matchesAlignFingerprint(file, { voice: "vieneu-Khác", chunkTexts })).toBe(false);
    expect(matchesAlignFingerprint(file, { voice: VOICE, chunkTexts: [chunkTexts[0]] })).toBe(false);
    expect(matchesAlignFingerprint(file, { voice: VOICE, chunkTexts: ["câu một", "câu khác"] })).toBe(false);
    expect(matchesAlignFingerprint(null, { voice: VOICE, chunkTexts })).toBe(false);
  });
});


it("đẩy từng lượt lời với đúng giọng VieNeu đã phân vai", () => {
  const groups = [[{ speaker: "narrator", voice: "vieneu-Đức Trí", style: "", text: "Tôi chờ.", pauseAfter: 1.2 }], [{ speaker: "An", voice: "vieneu-Ngọc Linh", style: "", text: "Mẹ ơi!" }]];
  const chunks = chunksOf({ text: "Tôi chờ. Mẹ ơi!", dir: "/tmp", voice: VOICE, groups });
  expect(chunks.map((chunk) => chunk.narrator)).toEqual(["Đức Trí", "Ngọc Linh"]);
  expect(chunks.map((chunk) => chunk.text)).toEqual(["Tôi chờ.", "Mẹ ơi!"]);
});
