import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  files: ["reference.vi.vtt"],
  save: vi.fn().mockResolvedValue(undefined),
  generate: vi.fn(),
  fetch: vi.fn(),
  captions: { text: "WEBVTT\n\n00:00:00.000 --> 00:00:20.000\nMẹ chồng bước ra rồi im lặng nhìn cánh cửa đóng lại." },
  done: vi.fn(), skip: vi.fn(), fail: vi.fn(),
}));
vi.mock("node:child_process", () => ({ execFile: Object.assign(vi.fn(), {
  [Symbol.for("nodejs.util.promisify.custom")]: mocks.execute,
}) }));
vi.mock("node:fs/promises", () => ({ mkdtemp: vi.fn().mockResolvedValue("/tmp/reference-test"), readFile: vi.fn(() => Promise.resolve(mocks.captions.text)), readdir: vi.fn(async () => mocks.files), rm: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/db", () => ({ db: () => ({ insert: () => ({ values: () => ({ onConflictDoUpdate: mocks.save }) }) }) }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/lib/youtube", () => ({ listYoutubeChannels: vi.fn().mockResolvedValue([{ key: "mine", auth: { channelId: "mine", refreshToken: "token" } }]), accessToken: vi.fn().mockResolvedValue("access") }));
vi.mock("@/lib/ai", () => ({ textProvider: () => ({ generateJson: mocks.generate, lastModel: "test" }) }));
vi.mock("@/lib/crew/overrides", () => ({ crewRoutes: () => [{ provider: "codex-cli", model: "test" }], loadCrewOverrides: vi.fn() }));
vi.mock("./crew", () => ({ runUrl: () => undefined, CrewRecorder: class { start() { return Promise.resolve({ done: mocks.done, skip: mocks.skip, fail: mocks.fail }); } } }));
import { collectLifeReferences } from "./life-reference";

const analysis = { isLifeStory: true, hookType: "Cảnh xung đột", mainConflictMinute: 1, escalationMinutes: [5, 15], dialoguePercent: 40, climaxMechanism: "Lựa chọn", endingStyle: "Hòa giải", themeGroup: "Gia đình", retentionDevice: "Câu hỏi chưa trả lời" };
function setup(ids = ["abcdefghijk"]) {
  mocks.execute.mockReset().mockResolvedValue({ stdout: "2026.11.23", stderr: "" });
  mocks.files = ["reference.vi.vtt"];
  mocks.generate.mockResolvedValue(analysis);
  mocks.fetch.mockImplementation((url: string) => Promise.resolve({ ok: true, json: () => Promise.resolve(url.includes("/search?") ? { items: ids.map(videoId => ({ id: { videoId } })) } : { items: ids.map(id => ({ id, snippet: { title: "Chuyện đời gia đình", channelTitle: "Ngoài", channelId: "other" }, statistics: { viewCount: "1000" }, contentDetails: { duration: "PT1H" } })) }) }));
  vi.stubGlobal("fetch", mocks.fetch);
}
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("lifereference command", () => {
  it("searches, analyzes one deduplicated video and saves only derived data", async () => {
    setup();
    await collectLifeReferences("lifereference");
    expect(mocks.generate).toHaveBeenCalledTimes(1);
    expect(mocks.save).toHaveBeenCalledOnce();
    const stored = mocks.save.mock.calls[0][0].set.value;
    expect(stored.videos).toHaveLength(1);
    expect(stored.lesson.length).toBeLessThanOrEqual(1500);
    expect(JSON.stringify(stored)).not.toContain("Mẹ chồng bước ra");
    expect(mocks.generate.mock.calls[0][0].prompt).toContain("[0.00–0.33 phút]");
  });
  it("continues a keyword when all higher-ranked videos belong to the channel", async () => {
    setup();
    const videoCalls: string[] = [];
    mocks.fetch.mockImplementation(async (url: string) => {
      const { pathname, searchParams } = new URL(url);
      const id = searchParams.get("id") ?? "";
      if (pathname.endsWith("/search")) {
        const next = searchParams.get("pageToken") === "second";
        return { ok: true, json: async () => ({
          items: [{ id: { videoId: next ? "external123" : "ownvideo123" } }],
          nextPageToken: next ? undefined : "second",
        }) };
      }
      videoCalls.push(id);
      return { ok: true, json: async () => ({ items: [{ id,
        snippet: { title: "Chuyện gia đình", channelTitle: "Kênh", channelId: id === "ownvideo123" ? "mine" : "outside" },
        statistics: { viewCount: "100" }, contentDetails: { duration: "PT40M" },
      }] }) };
    });
    await collectLifeReferences("lifereference:1");
    expect(videoCalls).toEqual(["ownvideo123", "external123"]);
    expect(mocks.save.mock.calls[0][0].set.value.videos[0].id).toBe("external123");
  });
  it("skips a non-life story identified from its transcript", async () => {
    setup();
    mocks.generate.mockResolvedValue({ ...analysis, isLifeStory: false });
    await expect(collectLifeReferences("lifereference:1")).rejects.toThrow("giữ nguyên bài học cũ");
    expect(mocks.skip).toHaveBeenCalledOnce();
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("rejects analysis timestamps outside the original duration", async () => {
    setup();
    mocks.generate.mockResolvedValue({ ...analysis, escalationMinutes: [61] });
    await expect(collectLifeReferences("lifereference:1")).rejects.toThrow("giữ nguyên bài học cũ");
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.fail.mock.calls[0][0].message).toMatch(/validate.*Mốc phân tích/);
  });
  it("uses uv's interpreter when PATH has only an old system Python and passes the cookie path verbatim", async () => {
    setup();
    vi.stubEnv("YTDLP_COOKIES_FILE", "/tmp/private folder/cookies.txt");
    mocks.execute.mockImplementation(async (file: string, args: string[]) => {
      if (args.includes("-c")) throw new Error("missing or older than 3.10");
      return { stdout: file === "uv" ? "/installed/python3.12\n" : "", stderr: "" };
    });
    await collectLifeReferences("lifereference:1");
    expect(mocks.execute).toHaveBeenCalledWith("/installed/python3.12",
      expect.arrayContaining(["venv"]), expect.anything());
    const download = mocks.execute.mock.calls.find(([, args]) => args.includes("--skip-download"));
    expect(download?.[1].slice(2, 4)).toEqual(["--cookies", "/tmp/private folder/cookies.txt"]);
  });
  it("records the AI failure reason", async () => {
    setup();
    mocks.generate.mockRejectedValue(new Error("provider timed out"));
    await expect(collectLifeReferences("lifereference:1")).rejects.toThrow("giữ nguyên bài học cũ");
    expect(mocks.fail.mock.calls[0][0].message).toMatch(/AI.*provider timed out/);
  });
  it.each([
    [[], "WEBVTT", /không có phụ đề vi/i],
    [["reference.vi.vtt"], "WEBVTT", /parse VTT/i],
  ] as const)("distinguishes absent subtitles from unusable VTT (%j)", async (files, text, reason) => {
    setup();
    mocks.files = [...files];
    const original = mocks.captions.text;
    try {
      mocks.captions.text = text;
      await expect(collectLifeReferences("lifereference:1")).rejects.toThrow("giữ nguyên bài học cũ");
      expect(mocks.fail.mock.calls[0][0].message).toMatch(reason);
    } finally {
      mocks.captions.text = original;
    }
  });
  it.each([true, false])("stops subsequent downloads only for a bot check (%s)", async blocked => {
    setup(["abcdefghijk", "external123"]);
    const downloads: string[][] = [];
    const reason = blocked ? "Sign in to confirm you’re not a bot" : "HTTP Error 503";
    mocks.execute.mockImplementation(async (_file, args: string[]) => {
      if (args.includes("--skip-download")) {
        downloads.push(args);
        if (downloads.length === 1) throw Object.assign(new Error("command failed"), { stderr: "x".repeat(600) + reason });
      }
      return { stdout: "2026.11.23", stderr: "" };
    });
    const batch = collectLifeReferences("lifereference:2");
    if (blocked) await expect(batch).rejects.toThrow(/dừng cả lô/i);
    else await batch;
    expect(downloads).toHaveLength(blocked ? 1 : 2);
    expect(mocks.fail.mock.calls[0][0].message).toContain(reason);
    expect(mocks.fail.mock.calls[0][0].message).not.toContain("x".repeat(501));
  });
});
