import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rawKey = "life_reference_raw_v1";
const derivedKey = "life_reference_v1";
const sentence = "Mẹ bước vào cửa rồi nhìn xuống chiếc đồng hồ.";
const caption = `WEBVTT\n\n00:00:00.000 --> 00:00:10.000\n${sentence}\n\n00:00:10.000 --> 00:00:20.000\n${sentence}\nBà ngồi xuống.`;

const mocks = vi.hoisted(() => ({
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
      return [{ value: mocks.rows.get(rawKey) }];
    } }) }),
    insert: () => ({ values: (row: {key: string; value: unknown}) => ({
      onConflictDoNothing: () => ({ returning: async () => {
        if (mocks.rows.has(row.key)) return [];
        mocks.rows.set(row.key, row.value);
        return [{ key: row.key }];
      } }),
      onConflictDoUpdate: async () => { mocks.rows.set(row.key, row.value); },
    }) }),
    delete: () => ({ where: () => ({ returning: async () => mocks.rows.delete(rawKey) ? [{ key: rawKey }] : [] }) }),
    transaction: async (work: (tx: unknown) => Promise<void>) => work(database),
  };
  return { db: () => database };
});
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
    expect(mocks.generate.mock.calls[0][0].prompt).toContain(sentence);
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
  });
});
