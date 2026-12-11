import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rawKey = "life_reference_raw_v1";
const derivedKey = "life_reference_v1";
const sentence = "Mẹ bước vào cửa rồi nhìn xuống chiếc đồng hồ.";
const caption = `WEBVTT\n\n00:00:00.000 --> 00:00:10.000\n${sentence}\n\n00:00:10.000 --> 00:00:20.000\n${sentence}\nBà ngồi xuống.`;

const mocks = vi.hoisted(() => ({
  withReservedTransaction: vi.fn(),
  execute: vi.fn(), generate: vi.fn(), loadSecrets: vi.fn(), delay: vi.fn(),
  done: vi.fn(), skip: vi.fn(), fail: vi.fn(),
  rows: new Map<string, unknown>(),
  channels: [{ channelId: "mine" }],
  files: ["reference.vi.vtt"],
  readFile: vi.fn(), rm: vi.fn(),
}));

vi.mock("node:child_process", () => ({ execFile: Object.assign(vi.fn(), {
  [Symbol.for("nodejs.util.promisify.custom")]: mocks.execute,
}) }));
vi.mock("node:timers/promises", () => ({ setTimeout: mocks.delay }));
vi.mock("node:fs/promises", () => ({
  mkdtemp: vi.fn().mockResolvedValue("/tmp/reference-test"), readFile: mocks.readFile,
  readdir: vi.fn(async () => mocks.files), rm: mocks.rm,
}));
vi.mock("@/db", () => {
  const database = {
    select: (fields: Record<string, unknown>) => ({ from: () => ({ where: async () => {
      if ("channelId" in fields) return mocks.channels;
      if (!mocks.rows.has(rawKey)) return [];
      return [{ value: mocks.rows.get(rawKey), version: "1" }];
    } }) }),
    insert: () => ({ values: (row: {key: string; value: unknown}) => ({
      onConflictDoNothing: () => ({ returning: async () => {
        if (mocks.rows.has(row.key)) return [];
        mocks.rows.set(row.key, row.value);
        return [{ key: row.key }];
      } }),
    }) }),
  };
  return { db: () => database };
});
vi.mock("@/db/transaction", () => ({ withReservedTransaction: mocks.withReservedTransaction }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: mocks.loadSecrets }));
vi.mock("@/lib/ai", () => ({ textProvider: () => ({ generateJson: mocks.generate, lastModel: "test" }) }));
vi.mock("@/lib/crew/overrides", () => ({ crewRoutes: () => [{ provider: "codex-cli", model: "test" }], loadCrewOverrides: vi.fn() }));
vi.mock("./crew", () => ({ runUrl: () => undefined, CrewRecorder: class { start() { return Promise.resolve({ done: mocks.done, skip: mocks.skip, fail: mocks.fail }); } } }));
import { collectLifeReferences } from "./life-reference";

const candidate = { id: "abcdefghijk", title: "Chuyện gia đình", channel: "Ngoài", channel_id: "other", duration: 3600, view_count: 1000 };
const analysis = { isLifeStory: true, hookType: "Cảnh xung đột", mainConflictMinute: 1, escalationMinutes: [5, 15], dialoguePercent: 40, climaxMechanism: "Lựa chọn", endingStyle: "Hòa giải", themeGroup: "Gia đình", retentionDevice: "Câu hỏi chưa trả lời" };
function searchResults(entries: object[], downloadError?: string) {
  mocks.execute.mockImplementation(async (_file, args: string[]) => {
    if (args.includes("--flat-playlist")) return { stdout: entries.map(entry => JSON.stringify(entry)).join("\n"), stderr: "" };
    if (args.includes("--skip-download") && downloadError) throw Object.assign(new Error("download failed"), {stderr: downloadError});
    return { stdout: "2026.11.23", stderr: "" };
  });
}
beforeEach(() => {
  vi.stubEnv("DB_URL", "postgres://unit.invalid/db");
  vi.stubEnv("SECRETS_KEY", "unit-test-key");
  vi.stubEnv("LIFE_REFERENCE_CHANNEL_IDS", "");
  mocks.rows.clear();
  mocks.withReservedTransaction.mockImplementation(work => work({
    delete: () => ({ where: () => ({ returning: async () => mocks.rows.delete(rawKey) ? [{ key: rawKey }] : [] }) }),
    insert: () => ({ values: (row: { key: string; value: unknown }) => ({
      onConflictDoUpdate: async () => { mocks.rows.set(row.key, row.value); },
    }) }),
  }));
  mocks.channels = [{ channelId: "mine" }];
  mocks.files = ["reference.vi.vtt"];
  mocks.readFile.mockResolvedValue(caption);
  mocks.generate.mockResolvedValue(analysis);
  searchResults([candidate]);
});
afterEach(() => { vi.clearAllMocks(); vi.unstubAllEnvs(); });

describe("lifereference", () => {
  it("analyze reports a missing raw batch before accessing YouTube", async () => {
    await expect(collectLifeReferences("lifereference:analyze")).rejects.toThrow(/lifereference:fetch/);
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it("fetch parses flat search results, filters own and short videos and stores deduplicated captions without a secret", async () => {
    vi.stubEnv("SECRETS_KEY", "");
    searchResults([candidate, candidate, { ...candidate, id: "ownvideo123", channel_id: "mine", view_count: 9999 },
      { ...candidate, id: "shortvid123", duration: 1800, view_count: 9999 }]);
    await collectLifeReferences("lifereference:fetch:3");
    const rows = mocks.rows.get(rawKey) as { transcript: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: candidate.id, channel: candidate.channel, views: 1000, durationSeconds: 3600 });
    expect(rows[0].transcript.split(sentence)).toHaveLength(2);
    expect(rows[0].transcript).toContain("Bà ngồi xuống.");
    expect(mocks.loadSecrets).not.toHaveBeenCalled();
    expect(mocks.generate).not.toHaveBeenCalled();
    expect(mocks.rm).toHaveBeenCalledOnce();
  });
  it("analyze reads the saved batch without yt-dlp, publishes the lesson and removes raw", async () => {
    await collectLifeReferences("lifereference:fetch:1");
    mocks.execute.mockClear();
    await collectLifeReferences("lifereference:analyze");
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(mocks.withReservedTransaction).toHaveBeenCalledOnce();
    expect(mocks.generate.mock.calls[0][0]).toMatchObject({ sensitivePrompt: true, prompt: expect.stringContaining(sentence) });
    expect(mocks.rows.has(rawKey)).toBe(false);
    expect(mocks.rows.get(derivedKey)).toMatchObject({ lesson: expect.any(String), videos: [{ id: candidate.id }] });
    expect(JSON.stringify(mocks.rows.get(derivedKey))).not.toContain(sentence);
  });
  it("legacy numeric command runs both phases", async () => {
    await collectLifeReferences("lifereference:1");
    expect(mocks.generate).toHaveBeenCalledOnce();
    expect(mocks.rows.has(derivedKey)).toBe(true);
    expect(mocks.rows.has(rawKey)).toBe(false);
  });
  it("spaces downloads by 2–5 seconds", async () => {
    searchResults([candidate, { ...candidate, id: "external123" }]);
    await collectLifeReferences("lifereference:fetch:2");
    const downloads = mocks.execute.mock.calls.flatMap(([, args], i) => args.includes("--skip-download") ? [mocks.execute.mock.invocationCallOrder[i]] : []);
    expect(downloads).toHaveLength(2);
    expect(mocks.delay.mock.calls.some(([ms], i) => ms >= 2000 && ms <= 5000 &&
      mocks.delay.mock.invocationCallOrder[i] > downloads[0] && mocks.delay.mock.invocationCallOrder[i] < downloads[1])).toBe(true);
  });
  it("preserves a pending batch when another fetch runs first", async () => {
    await collectLifeReferences("lifereference:fetch:1");
    const original = mocks.rows.get(rawKey);
    mocks.execute.mockClear();
    searchResults([{ ...candidate, id: "external123" }]);
    await expect(collectLifeReferences("lifereference:fetch:1")).rejects.toThrow();
    expect(mocks.rows.get(rawKey)).toEqual(original);
    expect(mocks.execute).not.toHaveBeenCalled();
  });
  it("can exclude the owner's channel using env when DB has no channel IDs", async () => {
    mocks.channels = [];
    vi.stubEnv("LIFE_REFERENCE_CHANNEL_IDS", "mine");
    searchResults([{ ...candidate, id: "ownvideo123", channel_id: "mine", view_count: 9999 }, candidate]);
    await collectLifeReferences("lifereference:fetch:1");
    expect(mocks.rows.get(rawKey)).toMatchObject([{ id: candidate.id }]);
  });
  it("retains raw after a provider failure and keeps transcripts out of diagnostics", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mocks.generate.mockRejectedValue(new Error(sentence));
      await expect(collectLifeReferences("lifereference:1")).rejects.toThrow();
      expect(mocks.rows.has(rawKey)).toBe(true);
      expect(mocks.rows.has(derivedKey)).toBe(false);
      for (const calls of [warn.mock.calls, error.mock.calls, mocks.fail.mock.calls]) {
        expect(calls.flat().map(String).join(" ")).not.toContain(sentence);
        expect(JSON.stringify(calls)).not.toContain(sentence);
      }
    } finally {
      warn.mockRestore();
      error.mockRestore();
    }
  });
  it.each([
    { files: [], text: caption, reason: "không có phụ đề vi" },
    { files: ["reference.vi.vtt"], text: "WEBVTT", reason: "parse VTT" },
  ])("reports unusable subtitles ($reason) and cleans the temporary directory", async ({ files, text, reason }) => {
    mocks.files = files;
    mocks.readFile.mockResolvedValue(text);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await expect(collectLifeReferences("lifereference:fetch:1")).rejects.toThrow();
      expect(warn).toHaveBeenCalledWith(expect.stringContaining(reason));
      expect(mocks.rows.has(rawKey)).toBe(false);
      expect(mocks.rm).toHaveBeenCalledOnce();
    } finally {
      warn.mockRestore();
    }
  });
  it("legacy reports the missing analysis secret after saving raw", async () => {
    vi.stubEnv("SECRETS_KEY", "");
    await expect(collectLifeReferences("lifereference:1")).rejects.toThrow(/analyze.*SECRETS_KEY/i);
    expect(mocks.rows.has(rawKey)).toBe(true);
    expect(mocks.rows.has(derivedKey)).toBe(false);
    expect(mocks.loadSecrets).not.toHaveBeenCalled();
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it.each(["--flat-playlist", "--skip-download"])("stops on a bot-check warning from a successful %s process", async flag => {
    mocks.execute.mockImplementation(async (_file, args: string[]) => {
      const stdout = args.includes("--flat-playlist") ? JSON.stringify(candidate) : "";
      return { stdout, stderr: args.includes(flag) ? "WARNING: HTTP Error 429" : "" };
    });
    await expect(collectLifeReferences("lifereference:fetch:2")).rejects.toThrow(/429|bot/i);
    expect(mocks.execute.mock.calls.filter(([, args]) => args.includes(flag))).toHaveLength(1);
    expect(mocks.rows.has(rawKey)).toBe(false);
  });
  it.each(["HTTP Error 429: Too Many Requests", "Sign in to confirm you’re not a bot"])("stops downloads on %s", async reason => {
    searchResults([candidate, { ...candidate, id: "external123" }], reason);
    await expect(collectLifeReferences("lifereference:fetch:2")).rejects.toThrow(/bot|429/i);
    expect(mocks.execute.mock.calls.filter(([, args]) => args.includes("--skip-download"))).toHaveLength(1);
  });
  it.each([
    { ...analysis, isLifeStory: false },
    { ...analysis, escalationMinutes: [61] },
    { ...analysis, hookType: sentence },
  ])("rejects unusable analysis without replacing the previous lesson", async invalid => {
    mocks.rows.set(derivedKey, { lesson: "trước" });
    mocks.generate.mockResolvedValue(invalid);
    await expect(collectLifeReferences("lifereference:1")).rejects.toThrow();
    expect(mocks.rows.get(derivedKey)).toEqual({ lesson: "trước" });
    if (!invalid.isLifeStory) expect(mocks.rows.has(rawKey)).toBe(false);
  });
});
