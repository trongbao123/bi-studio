import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MusicTrack } from "@/lib/music-library";
import { AI_MUSIC_ASSET_PREFIX, approvedTracksByMood, isAiMusicFile } from "./music-tracks";
import { lifeMusicCredit, musicCredit } from "./render";

const mocks = vi.hoisted(() => ({ readMusicLibrary: vi.fn() }));
vi.mock("@/lib/music-library", async (load) => ({
  ...(await load<typeof import("@/lib/music-library")>()),
  readMusicLibrary: mocks.readMusicLibrary,
}));

const CACHE_DIR = path.resolve(".cache", "music");
const KEVIN_FILE = path.resolve("pipeline/music/life/At Rest.mp3");
const RUN = `music-tracks-test-${process.pid}`;
const created: string[] = [];

function track(name: string, overrides: Partial<MusicTrack> = {}): MusicTrack {
  const asset = `${RUN}-${name}.mp3`;
  created.push(path.join(CACHE_DIR, asset));
  return {
    id: name,
    channel: "chuyen-doi",
    mood: "tension",
    prompt: "p",
    asset,
    url: `https://example.test/${asset}`,
    durationSec: 40,
    lufs: -18,
    status: "approved",
    createdAt: "2026-12-07T00:00:00.000Z",
    ...overrides,
  };
}

/** `fetch` giả: URL nằm trong `failing` thì trả 404, còn lại trả vài byte mp3. */
function stubFetch(failing: string[] = [], thrown: string[] = []) {
  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (thrown.some((part) => url.includes(part))) throw new Error("mạng đứt");
    if (failing.some((part) => url.includes(part))) return new Response("không có", { status: 404 });
    return new Response(new Uint8Array([0x49, 0x44, 0x33, 0, 0, 0]), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(async () => {
  await mkdir(CACHE_DIR, { recursive: true });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  await Promise.all(created.splice(0).flatMap((file) => [rm(file, { force: true }), rm(`${file}.part`, { force: true })]));
});

describe("approvedTracksByMood (AC-5; case 11)", () => {
  it("AC-5: chỉ tải bài đã duyệt, gom theo mood, file nằm trong .cache/music", async () => {
    const a = track("a", { mood: "tension" });
    const b = track("b", { mood: "tension" });
    const c = track("c", { mood: "calm" });
    const pending = track("p", { status: "pending" });
    const rejected = track("r", { status: "rejected" });
    mocks.readMusicLibrary.mockResolvedValue([a, b, c, pending, rejected]);
    const fetchMock = stubFetch();

    const table = await approvedTracksByMood("chuyen-doi");

    expect(table.tension.map((file) => path.basename(file)).sort()).toEqual([a.asset, b.asset].sort());
    expect(table.calm.map((file) => path.basename(file))).toEqual([c.asset]);
    for (const file of Object.values(table).flat()) expect(path.dirname(path.resolve(file))).toBe(CACHE_DIR);
    const urls = fetchMock.mock.calls.map(([input]) => String(input));
    expect(urls.some((url) => url.includes(pending.asset) || url.includes(rejected.asset))).toBe(false);
    expect(Object.values(table).flat().some((file) => file.includes(`${RUN}-p`) || file.includes(`${RUN}-r`))).toBe(false);
  });

  it("AC-5: chỉ lấy bài của đúng kênh được hỏi", async () => {
    const mine = track("mine");
    mocks.readMusicLibrary.mockResolvedValue([mine]);
    stubFetch();
    await approvedTracksByMood("chuyen-doi");
    expect(mocks.readMusicLibrary).toHaveBeenCalledWith("chuyen-doi");
  });

  it("case 11 / AC-7: một bài tải 404 bị bỏ, bài còn lại vẫn có, không ném", async () => {
    const good = track("good");
    const bad = track("bad");
    mocks.readMusicLibrary.mockResolvedValue([bad, good]);
    stubFetch([bad.asset]);
    const table = await approvedTracksByMood("chuyen-doi");
    expect(table.tension.map((file) => path.basename(file))).toEqual([good.asset]);
  });

  it("case 11 / AC-7: mọi bài của mood tải lỗi thì mood đó không còn bài AI (render lùi kho cũ)", async () => {
    const bad = track("only-bad");
    mocks.readMusicLibrary.mockResolvedValue([bad]);
    stubFetch([bad.asset]);
    const table = await approvedTracksByMood("chuyen-doi");
    expect(table.tension ?? []).toEqual([]);
  });

  it("case 11 / AC-7: lỗi mạng (fetch ném) cũng không làm render chết", async () => {
    const bad = track("net");
    mocks.readMusicLibrary.mockResolvedValue([bad]);
    stubFetch([], [bad.asset]);
    await expect(approvedTracksByMood("chuyen-doi")).resolves.toBeDefined();
  });

  it("file dở dang do tải lỗi không bị trả về như bài dùng được", async () => {
    const bad = track("partial");
    mocks.readMusicLibrary.mockResolvedValue([bad]);
    stubFetch([bad.asset]);
    const table = await approvedTracksByMood("chuyen-doi");
    expect((table.tension ?? []).some((file) => file.includes(bad.asset))).toBe(false);
  });

  it("AC-7: đọc thư viện lỗi (DB) thì trả bảng rỗng, không ném", async () => {
    mocks.readMusicLibrary.mockRejectedValue(new Error("DB sập"));
    stubFetch();
    const table = await approvedTracksByMood("chuyen-doi");
    expect(Object.values(table).flat()).toEqual([]);
  });

  it("chưa có bài duyệt nào thì bảng rỗng và không tải gì", async () => {
    mocks.readMusicLibrary.mockResolvedValue([track("p", { status: "pending" })]);
    const fetchMock = stubFetch();
    const table = await approvedTracksByMood("chuyen-doi");
    expect(Object.values(table).flat()).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("cache theo tên asset: bài đã có trong .cache/music thì không tải lại", async () => {
    const cached = track("cached");
    await writeFile(path.join(CACHE_DIR, cached.asset), "mp3");
    mocks.readMusicLibrary.mockResolvedValue([cached]);
    const fetchMock = stubFetch();
    const table = await approvedTracksByMood("chuyen-doi");
    expect(table.tension.map((file) => path.basename(file))).toEqual([cached.asset]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("isAiMusicFile — nhận diện theo tên file, không theo thư mục (MAJOR 1)", () => {
  it("tên asset có tiền tố của producer là bài AI", () => {
    expect(isAiMusicFile(path.join(CACHE_DIR, `${AI_MUSIC_ASSET_PREFIX}chuyen-doi-calm-1.mp3`))).toBe(true);
  });

  it("đường dẫn lưu từ máy khác (runner Linux, workspace khác) vẫn nhận ra bài AI", () => {
    expect(isAiMusicFile(`/home/runner/work/bi-studio/bi-studio/.cache/music/${AI_MUSIC_ASSET_PREFIX}lich-su-calm-1a2b3c4d.mp3`)).toBe(true);
    expect(isAiMusicFile(`D:\\agent\\_work\\repo\\.cache\\music\\${AI_MUSIC_ASSET_PREFIX}lich-su-calm-1a2b3c4d.mp3`)).toBe(true);
  });

  it("bài Kevin MacLeod trong kho là không phải bài AI", () => {
    expect(isAiMusicFile(KEVIN_FILE)).toBe(false);
    expect(isAiMusicFile(path.resolve("pipeline/music/history/At Rest.mp3"))).toBe(false);
  });

  it("file không có tiền tố, hay chuỗi rỗng, không phải bài AI", () => {
    expect(isAiMusicFile(path.resolve(".cache/other/x.mp3"))).toBe(false);
    expect(isAiMusicFile(path.join(CACHE_DIR, "chuyen-doi-calm-1.mp3"))).toBe(false);
    expect(isAiMusicFile("")).toBe(false);
  });
});

describe("approvedTracksByMood — phần tử thư viện hỏng (MINOR a)", () => {
  it("bài thiếu asset/url bị bỏ, bài lành vẫn có, không ném", async () => {
    const good = track("ok");
    const noAsset = { ...track("noasset"), asset: undefined } as unknown as MusicTrack;
    const noUrl = { ...track("nourl"), url: undefined } as unknown as MusicTrack;
    mocks.readMusicLibrary.mockResolvedValue([noAsset, noUrl, good]);
    stubFetch();
    const table = await approvedTracksByMood("chuyen-doi");
    expect(table.tension.map((file) => path.basename(file))).toEqual([good.asset]);
  });
});

describe("ghi công nhạc (AC-6; case 12)", () => {
  const aiFile = path.join(CACHE_DIR, `${AI_MUSIC_ASSET_PREFIX}chuyen-doi-calm-1.mp3`);

  it("case 12: video dùng 1 bài AI + 1 bài CC BY thì ghi công chỉ có bài CC BY", () => {
    const credit = lifeMusicCredit([aiFile, KEVIN_FILE]);
    expect(credit).toContain("At Rest");
    expect(credit).toContain("Kevin MacLeod");
    expect(credit).toContain("creativecommons.org/licenses/by/4.0");
    expect(credit).not.toContain("chuyen-doi-calm-1");
    expect(credit).not.toContain(AI_MUSIC_ASSET_PREFIX);
  });

  it("AC-6: video chỉ dùng bài AI thì không có dòng ghi công", () => {
    expect(lifeMusicCredit([aiFile])).toBe("");
  });

  it("AC-6: ghi công một bài AI (musicCredit) trả rỗng", () => {
    expect(musicCredit(aiFile)).toBe("");
  });

  it("AC-6: bài CC BY vẫn ghi công như cũ", () => {
    expect(lifeMusicCredit([KEVIN_FILE])).toContain('"At Rest" – Kevin MacLeod');
    expect(musicCredit(KEVIN_FILE)).toContain("Kevin MacLeod");
  });
});


describe("actual music source engine", () => {
  it("retains CPU/Kaggle/library provenance in asset basenames", async () => {
    const { musicSourcesForFiles } = await import("./music-tracks");
    expect(musicSourcesForFiles(["/cache/ai-music-cpu-life-calm.mp3", "C:\\cache\\ai-music-kaggle-history.mp3", "/cache/ai-music-old.mp3", "pipeline/music/Rites.mp3"])).toEqual([
      { asset: "ai-music-cpu-life-calm.mp3", engine: "cpu" },
      { asset: "ai-music-kaggle-history.mp3", engine: "kaggle" },
      { asset: "ai-music-old.mp3", engine: "kaggle" },
      { asset: "Rites.mp3", engine: "library" },
    ]);
  });
});
