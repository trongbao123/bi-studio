import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  save: vi.fn().mockResolvedValue(undefined),
  generate: vi.fn(),
  fetch: vi.fn(),
  captions: { text: "WEBVTT\n\n00:00:00.000 --> 00:00:20.000\nMẹ chồng bước ra rồi im lặng nhìn cánh cửa đóng lại." },
  done: vi.fn(), skip: vi.fn(), fail: vi.fn(),
}));
vi.mock("node:child_process", () => ({ execFile: (_file: string, _args: string[], _options: unknown, callback: (error: null, stdout: string, stderr: string) => void) => callback(null, "2026.11.23\n", "") }));
vi.mock("node:fs/promises", () => ({ mkdtemp: vi.fn().mockResolvedValue("/tmp/reference-test"), readFile: vi.fn(() => Promise.resolve(mocks.captions.text)), readdir: vi.fn().mockResolvedValue(["reference.vi.vtt"]), rm: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/db", () => ({ db: () => ({ insert: () => ({ values: () => ({ onConflictDoUpdate: mocks.save }) }) }) }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/lib/youtube", () => ({ listYoutubeChannels: vi.fn().mockResolvedValue([{ key: "mine", auth: { channelId: "mine", refreshToken: "token" } }]), accessToken: vi.fn().mockResolvedValue("access") }));
vi.mock("@/lib/ai", () => ({ textProvider: () => ({ generateJson: mocks.generate, lastModel: "test" }) }));
vi.mock("@/lib/crew/overrides", () => ({ crewRoutes: () => [{ provider: "codex-cli", model: "test" }], loadCrewOverrides: vi.fn() }));
vi.mock("./crew", () => ({ runUrl: () => undefined, CrewRecorder: class { start() { return Promise.resolve({ done: mocks.done, skip: mocks.skip, fail: mocks.fail }); } } }));
import { collectLifeReferences } from "./life-reference";

const analysis = { isLifeStory: true, hookType: "Cảnh xung đột", mainConflictMinute: 1, escalationMinutes: [5, 15], dialoguePercent: 40, climaxMechanism: "Lựa chọn", endingStyle: "Hòa giải", themeGroup: "Gia đình", retentionDevice: "Câu hỏi chưa trả lời" };
function setup() {
  mocks.generate.mockResolvedValue(analysis);
  mocks.fetch.mockImplementation((url: string) => Promise.resolve({ ok: true, json: () => Promise.resolve(url.includes("/search?") ? { items: [{ id: { videoId: "abcdefghijk" } }] } : { items: [{ id: "abcdefghijk", snippet: { title: "Chuyện đời gia đình", channelTitle: "Ngoài", channelId: "other" }, statistics: { viewCount: "1000" }, contentDetails: { duration: "PT1H" } }] }) }));
  vi.stubGlobal("fetch", mocks.fetch);
}
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });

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
    expect(mocks.fail).toHaveBeenCalledOnce();
  });
  it("preserves old reference if all video analyses fail and sanitizes failure output", async () => {
    setup();
    mocks.generate.mockRejectedValue(new Error("PRIVATE TRANSCRIPT TEXT"));
    await expect(collectLifeReferences("lifereference:1")).rejects.toThrow("giữ nguyên bài học cũ");
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.fail.mock.calls[0][0].message).not.toContain("PRIVATE");
  });
});
