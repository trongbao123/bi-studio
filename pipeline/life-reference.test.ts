import { fixturePlaybook } from "../tests/fixtures/life-meta-playbook";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rawKey = "life_reference_raw_v1";
const derivedKey = "life_reference_v1";
const sentence = "Mẹ bước vào cửa rồi nhìn xuống bàn tay run run.";
const caption = `WEBVTT\n\n00:00:00.000 --> 00:00:10.000\n${sentence}\n\n00:00:10.000 --> 00:00:20.000\n${sentence}\nBà ngồi xuống.`;

const mocks = vi.hoisted(() => ({
  withReservedTransaction: vi.fn(), inspectThumbnails: vi.fn(),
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
      if ("key" in fields && "value" in fields) return [...mocks.rows].map(([key, value]) => ({ key, value }));
      if ("channelId" in fields) return mocks.channels;
      if ("value" in fields && !("version" in fields)) return [{ value: mocks.rows.get(derivedKey) }];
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
vi.mock("./life-reference-vision", () => ({ inspectRivalThumbnails: mocks.inspectThumbnails }));
vi.mock("@/db/transaction", () => ({ withReservedTransaction: mocks.withReservedTransaction }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: mocks.loadSecrets }));
vi.mock("@/lib/ai", () => ({ textProvider: () => ({ generateJson: mocks.generate, lastModel: "test" }) }));
vi.mock("./crew", () => ({ runUrl: () => undefined, CrewRecorder: class { start() { return Promise.resolve({ done: mocks.done, skip: mocks.skip, fail: mocks.fail }); } } }));
import { getLifeReference } from "@/lib/story/life-reference";
import { collectLifeReferences } from "./life-reference";

const candidate = { id: "abcdefghijk", title: "Chuyện gia đình", channel: "Ngoài", channel_id: "other", duration: 3600, view_count: 1000 };
const analysis = { hookNote: "Người kể bắt gặp một cuộc cãi vã.", hookType: "[life.reference_hook_types#1]", mainConflictMinute: 1, escalationMinutes: [5, 15], dialoguePercent: 40, climaxMechanism: "[life.climax_labels#1]", endingStyle: "[life.reference_ending_styles#1]", themeGroup: "[life.group_labels#1]", narrativeVoice: "[life.reference_voices#1]" };
const tenSources = Array.from({ length: 10 }, (_, index) => ({
  ...candidate, id: `reference0${index}`, channel_id: `channel${index}`, channel: index === 0 ? "Mái Lá Bờ Ao Radio" : candidate.channel,
}));
function searchResults(entries: object[], downloadError?: string) {
  mocks.execute.mockImplementation(async (_file, args: string[]) => {
    if (args.includes("--flat-playlist")) return { stdout: entries.map(entry => JSON.stringify(entry)).join("\n"), stderr: "" };
    if (args.includes("--skip-download") && !downloadError) {
      const id = args.at(-1)?.split("v=")[1];
      const details = entries.find(entry => "id" in entry && entry.id === id);
      return { stdout: JSON.stringify({ ...details, description: "Mô tả đầy đủ", tags: ["tuổi già"], thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, upload_date: "20261213", channel_follower_count: 210 }), stderr: "" };
    }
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
    select: () => ({ from: () => ({ where: () => ({ for: async () => mocks.rows.has(rawKey) ? [{ key: rawKey }] : [] }) }) }),
    delete: () => ({ where: () => ({ returning: async () => mocks.rows.delete(rawKey) ? [{ key: rawKey }] : [] }) }),
    insert: () => ({ values: (row: { key: string; value: unknown }) => ({
      onConflictDoUpdate: async () => { mocks.rows.set(row.key, row.value); },
    }) }),
  }));
  mocks.channels = [{ channelId: "mine" }];
  mocks.files = ["reference.vi.vtt"];
  mocks.readFile.mockResolvedValue(caption);
  mocks.inspectThumbnails.mockImplementation(async (sources: { id: string }[]) =>
    Object.fromEntries(sources.map(({ id }) => [id, { layout: "Gương mặt bên trái", colors: "Vàng và trắng", emotion: "Sốc", lettering: "Hai dòng viền đen" }])));
  mocks.generate.mockImplementation(async ({ schema }) => schema.parse(schema.shape.titleRules
    ? { titleRules: "Câu thoại", descriptionRules: "Nêu tuổi", audienceTags: ["tuổi già", "NGOAI", "nghe kênh Ngoài", "mái lá bờ ao", "mailaboao"], thumbnailRules: "Gương mặt cận" }
    : schema.shape.format
    ? { format: "narration", isLifeStory: true } : analysis));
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
      { ...candidate, id: "shortvid123", duration: 1199, view_count: 9999 }]);
    await collectLifeReferences("lifereference:fetch:3");
    const queries = mocks.execute.mock.calls.flatMap(([, args]) => args.filter((arg: string) => arg.startsWith("ytsearch")));
    expect(queries).toHaveLength(9);
    const limits = queries.map(query => Number(/^ytsearch([1-9]\d*):/u.exec(query)?.[1]));
    expect(limits.reduce((total, limit) => total + limit, 0)).toBe(30);
    const rows = mocks.rows.get(rawKey) as { transcript: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: candidate.id, channel: candidate.channel, views: 1000, durationSeconds: 3600 });
    expect(rows[0]).toMatchObject({ description: "Mô tả đầy đủ", tags: ["tuổi già"], subscribers: 210, uploadedOn: "2026-12-13", thumbnailUrl: `https://i.ytimg.com/vi/${candidate.id}/hqdefault.jpg` });
    expect(rows[0].transcript.split(sentence)).toHaveLength(2);
    expect(rows[0].transcript).toContain("Bà ngồi xuống.");
    expect(mocks.loadSecrets).not.toHaveBeenCalled();
    expect(mocks.generate).not.toHaveBeenCalled();
    expect(mocks.rm).toHaveBeenCalledOnce();
  });
  it("analyze reads the saved batch without yt-dlp, publishes the lesson and removes raw", async () => {
    searchResults(tenSources);
    await collectLifeReferences("lifereference:fetch:10");
    mocks.execute.mockClear();
    await collectLifeReferences("lifereference:analyze");
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(mocks.withReservedTransaction).toHaveBeenCalledOnce();
    expect(mocks.generate.mock.calls[0][0]).toMatchObject({ sensitivePrompt: true, prompt: expect.stringContaining(sentence) });
    expect(mocks.rows.has(rawKey)).toBe(false);
    expect(mocks.rows.get(derivedKey)).toMatchObject({ lesson: expect.any(String), version: 2, videos: expect.arrayContaining([expect.objectContaining({ id: "reference00" })]) });
    expect(JSON.stringify(mocks.rows.get(derivedKey))).not.toContain(sentence);
    expect(mocks.inspectThumbnails).toHaveBeenCalledOnce();
    expect(mocks.rows.get("life_meta_playbook_v1")).toMatchObject({ sources: expect.arrayContaining([
      expect.objectContaining({ subscribers: 210, views: 1000, description: "Mô tả đầy đủ", breakoutRatio: 1000 / 210 }),
    ]) });
    expect(mocks.rows.get("life_meta_playbook_v1")).toMatchObject({
      version: 1, titleRules: "Câu thoại", audienceTags: ["tuổi già"], examples: expect.arrayContaining([expect.objectContaining({ title: candidate.title })]),
    });
  });
  it("dùng tag từ bản seed nếu cả mẫu mới và bản học cũ chỉ còn tên đối thủ", async () => {
    searchResults(tenSources);
    await collectLifeReferences("lifereference:fetch:10");
    mocks.rows.set("life_meta_playbook_v1", { ...fixturePlaybook, audienceTags: ["Ngoài"] });
    mocks.rows.set("life_meta_playbook_default_v1", fixturePlaybook);
    const generate = mocks.generate.getMockImplementation()!;
    mocks.generate.mockImplementation(async request => {
      const result = await generate(request);
      return request.schema.shape.titleRules ? { ...result, audienceTags: ["Ngoài"] } : result;
    });

    await collectLifeReferences("lifereference:analyze");
    expect(mocks.rows.get("life_meta_playbook_v1")).toMatchObject({ audienceTags: fixturePlaybook.audienceTags });
  });
  it("giữ bài học cấu trúc, bản học metadata cũ và lô chờ khi Qwen lỗi", async () => {
    searchResults(tenSources);
    await collectLifeReferences("lifereference:fetch:10");
    const pending = mocks.rows.get(rawKey);
    const previous = { version: 1, titleRules: "Bản học trước" };
    mocks.rows.set("life_meta_playbook_v1", previous);
    mocks.inspectThumbnails.mockRejectedValueOnce(new Error("Qwen timeout"));
    await expect(collectLifeReferences("lifereference:analyze")).rejects.toThrow(/Qwen timeout/);
    expect(mocks.rows.get(derivedKey)).toMatchObject({ version: 2, videos: expect.arrayContaining([expect.objectContaining({ id: "reference00" })]) });
    expect(mocks.rows.get(rawKey)).toEqual(pending);
    expect(mocks.rows.get("life_meta_playbook_v1")).toBe(previous);
    await collectLifeReferences("lifereference:analyze");
    expect(mocks.rows.has(rawKey)).toBe(false);
    expect(mocks.rows.get("life_meta_playbook_v1")).not.toBe(previous);
  });
  it("dựng lại bản học từ nhãn đã lưu trước khi có hookNote", async () => {
    const { hookNote, ...oldAnalysis } = analysis;
    const videos = tenSources.map(source => ({
      id: source.id, channelId: source.channel_id, channel: source.channel, title: source.title,
      views: source.view_count, durationSeconds: source.duration, analysis: { ...oldAnalysis, hookType: "[life.reference_hook_types#1]" },
    }));
    mocks.rows.set(derivedKey, { version: 2, scannedAt: new Date().toISOString(), lesson: "Bản học cũ chưa có ghi chú.", videos });
    const reference = await getLifeReference();
    expect(reference?.lesson).toContain("[life.reference_lesson_sample]");
    expect(reference?.lesson).not.toContain("Bản học cũ");
    expect(reference?.videos[0].analysis).not.toHaveProperty("hookNote", hookNote);
  });
  it("keeps a readable legacy lesson when one film leaves nine confirmed stories", async () => {
    const legacy = { scannedAt: new Date().toISOString(), lesson: "Bản học trước", videos: [{
      id: candidate.id, channel: candidate.channel, channelId: candidate.channel_id, title: candidate.title,
      views: 1000, durationSeconds: 3600, analysis: { hookType: "Nhãn cũ", climaxMechanism: "Lựa chọn",
        endingStyle: "[life.reference_ending_styles#1]", themeGroup: "[life.group_labels#1]", retentionDevice: "Tò mò",
        mainConflictMinute: null, escalationMinutes: [], dialoguePercent: 72 },
    }] };
    mocks.rows.set(derivedKey, legacy);
    searchResults(tenSources);
    mocks.generate.mockResolvedValueOnce({ format: "multi_role", isLifeStory: true });
    await expect(collectLifeReferences("lifereference:10")).rejects.toThrow(/9 video hợp lệ.*10/);
    expect(mocks.rows.get(derivedKey)).toEqual(legacy);
    expect(await getLifeReference()).toEqual(legacy);
    expect(mocks.rows.has(rawKey)).toBe(false);
  });
  it("legacy numeric command runs both phases", async () => {
    mocks.rows.set(derivedKey, { lesson: "trước" });
    await expect(collectLifeReferences("lifereference:1")).rejects.toThrow(/1 video hợp lệ.*10/);
    expect(mocks.generate).toHaveBeenCalledTimes(2);
    expect(mocks.generate.mock.calls.map(([request]) => request.job)).toEqual(["reference-analyst", "reference-analyst"]);
    expect(mocks.rows.get(derivedKey)).toEqual({ lesson: "trước" });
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
  it("đối chiếu id video và kênh với bản ghi đầy đủ trước khi thu", async () => {
    mocks.execute.mockImplementation(async (_file, args: string[]) => {
      if (args.includes("--flat-playlist")) return { stdout: JSON.stringify(candidate), stderr: "" };
      const changed = { ...candidate, channel_id: "mine", thumbnail: "https://i.ytimg.com/vi/abcdefghijk/default.jpg",
        description: "Mô tả", tags: [], upload_date: "20261213", channel_follower_count: 210 };
      return { stdout: JSON.stringify(changed), stderr: "" };
    });
    await expect(collectLifeReferences("lifereference:fetch:1")).rejects.toThrow();
    expect(mocks.rows.has(rawKey)).toBe(false);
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
  ])("keeps original metadata without claiming a transcript ($reason) and cleans the temporary directory", async ({ files, text, reason }) => {
    mocks.files = files;
    mocks.readFile.mockResolvedValue(text);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await collectLifeReferences("lifereference:fetch:1");
      expect(warn).toHaveBeenCalledWith(expect.stringContaining(reason));
      expect(mocks.rows.get(rawKey)).toEqual([expect.objectContaining({ id: candidate.id, description: "Mô tả đầy đủ" })]);
      expect(mocks.rows.get(rawKey)).toEqual([expect.not.objectContaining({ transcript: expect.any(String) })]);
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
  it.each(["multi_role", "uncertain"])("excludes %s before structural analysis", async format => {
    mocks.generate.mockResolvedValueOnce({ format, isLifeStory: true });
    mocks.rows.set(derivedKey, { lesson: "trước" });
    await expect(collectLifeReferences("lifereference:1")).rejects.toThrow(/0 video hợp lệ/);
    expect(mocks.generate).toHaveBeenCalledOnce();
    expect(mocks.rows.get(derivedKey)).toEqual({ lesson: "trước" });
    expect(mocks.rows.has(rawKey)).toBe(false);
  });
  it("backfills a missing caption before stopping at the requested count", async () => {
    searchResults([candidate, { ...candidate, id: "external123" }, { ...candidate, id: "external456" }]);
    mocks.readFile.mockResolvedValueOnce("WEBVTT");
    await collectLifeReferences("lifereference:fetch:2");
    const rows = mocks.rows.get(rawKey) as { id: string; transcript?: string }[];
    expect(rows.filter(row => row.transcript)).toMatchObject([{ id: "external123" }, { id: "external456" }]);
    expect(rows.find(row => row.id === candidate.id)?.transcript).toBeUndefined();
  });
  it("keeps the pending batch if conflict or escalation times exceed the duration", async () => {
    mocks.generate.mockResolvedValueOnce({ format: "narration", isLifeStory: true })
      .mockResolvedValueOnce({ ...analysis, escalationMinutes: [61] });
    await expect(collectLifeReferences("lifereference:1")).rejects.toThrow(/thử lại/);
    expect(mocks.rows.has(rawKey)).toBe(true);
    expect(mocks.rows.has(derivedKey)).toBe(false);
  });
});
