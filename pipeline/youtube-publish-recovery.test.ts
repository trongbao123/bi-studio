import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { series, videos } from "@/db/schema";
import { notify } from "@/lib/notify";
import { TRUE_LIFE_OWNER_ONLY_MESSAGE } from "@/lib/story/true-life";
import { autoPublishEligible, publishToYoutube } from "./youtube";

const mocks = vi.hoisted(() => ({
  genre: "Bóng đá", channel: "bong-da", uploadError: null as string | null, uploadFails: false,
  patches: [] as Record<string, unknown>[], trueLife: false, isMissing: false, reject: vi.fn(), flush: vi.fn(), uploads: vi.fn(),
}));
const qc = { decision: "publish", sourceAssetId: 17, issues: [], score: 96, editorialFloor: 96, machinePass: true, aiCoverage: 1, machineProblems: [] };
const video = () => ({
  id: 1, chapterId: 5, status: "ready", uploadStatus: "uploading", uploadError: mocks.uploadError, publishAt: null, youtubeVideoId: null, qc,
  assets: { "long.mp4": 17 }, meta: { title: "Bản tin", description: "Mô tả", tags: [], ...(mocks.trueLife ? { trueLife: { key: "a", sources: [] } } : {}) },
  autoPublish: true, episodeChapters: 0, channel: mocks.channel, ytId: null, genre: mocks.genre, seriesId: 1,
});

function chain(rows: unknown[]): unknown {
  const target = Promise.resolve(rows);

  return new Proxy({}, { get: (_, key) => key === "then" ? target.then.bind(target) : () => chain(rows) });
}

vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({ from: (table: unknown) => {
      if (table === videos) return chain(mocks.isMissing ? [] : [video()]);
      if (table === series) return chain([{ genre: mocks.genre, channel: mocks.channel }]);

      return chain([{ seriesId: 1 }]);
    } }),
    update: () => ({ set: (patch: Record<string, unknown>) => ({ where: () => updated(patch) }) }),
  }),
}));

async function write(patch: Record<string, unknown>) {
  if (mocks.reject(patch)) throw new Error("ECONNRESET");
  mocks.patches.push(patch);

  return [{ id: 1 }];
}

function updated(patch: Record<string, unknown>) {
  const written = write(patch);

  return Object.assign(written, { returning: () => written });
}
vi.mock("@/lib/youtube", () => ({
  accessToken: async () => "bearer", channelOfVideo: async () => mocks.channel, getYoutubeAuth: async () => ({ refreshToken: "r", channel: "c" }),
  cleanTags: () => [], noAngle: (value: string) => value, YoutubeAuthError: class extends Error {},
}));
vi.mock("./football-edition", () => ({ isFootballEditionExpired: async () => false }));
vi.mock("./schedule", () => ({ keepOrNextSlot: async () => new Date("2027-01-01T12:00:00Z") }));
vi.mock("./companion-short", () => ({ companionMeta: () => "companion", queueCompanion: () => ({}), publishCompanionShort: async () => ({ total: 0, youtubeIds: [] }) }));
vi.mock("./progress", () => ({ Tracker: class {
  start() {}
  log() {}
  tick() {}
  warn() {}
  total() {}
  finish() {}
  async flush() { await mocks.flush(); }
} }));
vi.mock("./crew", () => ({ CrewRecorder: class { async start() { return { done: async () => undefined, fail: async () => undefined }; } }, runUrl: () => null }));
vi.mock("./playlist", () => ({ addToSeriesPlaylist: async () => "pl", playlistUrl: () => "url" }));
vi.mock("@/lib/notify", () => ({ WEB_URL: "http://localhost", escapeHtml: String, notify: vi.fn() }));
vi.mock("@/lib/yt-units", () => ({ recordYoutubeUnits: async () => undefined }));
vi.mock("@/lib/story/life-elder-hold", () => ({ hasLifeElderRewriteHold: async () => false, hasLifeElderVideoPublicationHold: async () => false }));
vi.mock("@/lib/crew/publish-evidence", () => ({ passesPublicationReview: () => true, PUBLICATION_REVIEW_REQUIRED: "review" }));
vi.mock("@/lib/crew/qc-score", async (original) => ({ ...(await original<object>()), loadQcThresholds: async () => ({ pass: 90 }) }));

const message = () => vi.mocked(notify).mock.calls.map(([text]) => text).join("\n");
const returnedToOwner = () => mocks.patches.filter((patch) => patch.uploadStatus === "failed" || patch.uploadStatus === "none");
const savedId = () => mocks.patches.filter((patch) => patch.youtubeVideoId === "yt-1");
let file = "";
const publish = () => publishToYoutube(1, { long: file, longAssetId: 17, ownerPublication: true });

beforeEach(async () => {
  vi.clearAllMocks();
  mocks.patches = [];
  mocks.uploadError = null;
  mocks.uploadFails = false;
  mocks.reject.mockReturnValue(false);
  mocks.flush.mockResolvedValue(undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  file = path.join(await mkdtemp(path.join(tmpdir(), "recovery-")), "long.mp4");
  await writeFile(file, "video");
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    if (init.method !== "POST") return Response.json({ id: "yt-1" });
    mocks.uploads();
    if (mocks.uploadFails) return new Response("no", { status: 500 });

    return new Response(null, { status: 200, headers: { location: "https://upload.test/s" } });
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe.each([["Bóng đá", "bong-da"], ["Chuyện đời", "chuyen-doi"]])("đăng YouTube không đăng trùng (%s)", (genre, channel) => {
  beforeEach(() => {
    mocks.genre = genre;
    mocks.channel = channel;
  });

  it("lưu id lỗi một lần thì lưu lại được, không trả video về chờ đăng", async () => {
    mocks.reject.mockImplementationOnce((patch) => Boolean(patch.youtubeVideoId));
    await publish();
    expect(savedId()).toHaveLength(1);
    expect(mocks.patches.at(-1)).toMatchObject({ status: "published", uploadStatus: "scheduled" });
    expect(returnedToOwner()).toEqual([]);
    expect(message()).not.toContain("đăng tay");
  });

  it("không lưu được id thì giữ uploading và ghi id vào uploadError để đối soát", async () => {
    mocks.reject.mockImplementation((patch) => Boolean(patch.youtubeVideoId));
    await publish();
    expect(returnedToOwner()).toEqual([]);
    expect(mocks.patches.at(-1)).toEqual({ uploadError: expect.stringMatching(/^CẦN ĐỐI SOÁT YOUTUBE: youtu\.be\/yt-1 /) });
    expect(message()).toContain("youtu.be/yt-1");
    expect(message()).not.toContain("đăng tay");
  });

  it("không ghi nổi dấu chốt thì dặn đợi dấu đang tải hết hạn rồi mới đối soát", async () => {
    mocks.reject.mockImplementation((patch) => !String(patch.uploadError).includes("đang tải lên"));
    await publish();
    expect(message()).toContain("đợi 10 phút rồi chạy workflow render với video_id = reconcile:1:yt-1");
  });

  it("lỗi sau khi đã lưu id thì không về ready/failed, không báo đăng tay", async () => {
    mocks.reject.mockImplementation((patch) => patch.status === "published" && !patch.youtubeVideoId && !patch.uploadError);
    await publish();
    expect(returnedToOwner()).toEqual([]);
    expect(mocks.patches.at(-1)).toMatchObject({ status: "published", uploadStatus: "scheduled" });
    expect(message()).not.toContain("đăng tay");
  });

  it("đã lưu id rồi DB hỏng hẳn: vẫn báo đã lên, không coi là chờ đối soát", async () => {
    mocks.reject.mockImplementation((patch) => !patch.youtubeVideoId && !String(patch.uploadError).includes("đang tải lên"));
    await publish();
    expect(savedId()).toHaveLength(1);
    expect(mocks.reject.mock.calls.filter(([patch]) => String(patch.uploadError).startsWith("CẦN ĐỐI SOÁT YOUTUBE: youtu.be"))).toEqual([]);
    expect(message()).toContain("KHÔNG đăng lại, chỉ kiểm danh sách phát");
    expect(message()).not.toContain("cần đối soát");
  });

  it("ghi tiến độ lỗi cũng không làm hàm ném ra hay trả video về chờ đăng", async () => {
    mocks.flush.mockRejectedValue(new Error("db down"));
    mocks.reject.mockImplementation((patch) => Boolean(patch.youtubeVideoId));
    await expect(publish()).resolves.toBeUndefined();
    expect(returnedToOwner()).toEqual([]);
  });

  it("upload lỗi thật thì vẫn failed và báo đăng tay như cũ", async () => {
    mocks.uploadFails = true;
    await publish();
    expect(returnedToOwner()).toEqual([expect.objectContaining({ uploadStatus: "failed" })]);
    expect(message()).toContain("đăng tay");
  });

  it("hàng đang chờ đối soát thì không upload lại và không tự đăng", async () => {
    mocks.uploadError = "CẦN ĐỐI SOÁT YOUTUBE: youtu.be/yt-1 (ECONNRESET)";
    vi.stubEnv("GITHUB_ACTIONS", "true");
    await publish();
    expect(mocks.uploads).not.toHaveBeenCalled();
    expect(mocks.patches).toEqual([]);
    await expect(autoPublishEligible(1)).resolves.toBe(false);
  });
});

describe("chuyện có thật chỉ chủ kênh đăng", () => {
  beforeEach(() => {
    mocks.genre = "Chuyện đời";
    mocks.channel = "chuyen-doi";
    mocks.trueLife = true;
    vi.stubEnv("GITHUB_ACTIONS", "true");
  });

  afterEach(() => {
    mocks.trueLife = false;
    mocks.isMissing = false;
    vi.unstubAllEnvs();
  });

  it("AC-6: video thường đủ điều kiện thì tự đăng, video không còn trong kho thì không", async () => {
    mocks.trueLife = false;
    const present = await autoPublishEligible(1);
    mocks.isMissing = true;
    const missing = await autoPublishEligible(1);

    expect(present).toBe(true);
    expect(missing).toBe(false);
  });

  it("AC-6: video mang dấu trueLife không được tự đăng", async () => {
    await expect(autoPublishEligible(1)).resolves.toBe(false);
  });

  it("AC-6: đường upload không phải chủ kênh bấm thì không tải lên YouTube", async () => {
    await publishToYoutube(1, { long: file, longAssetId: 17 });

    expect(mocks.uploads).not.toHaveBeenCalled();
    expect(mocks.patches.map((patch) => patch.uploadError)).toContain(TRUE_LIFE_OWNER_ONLY_MESSAGE);
  });

  it("AC-6: chủ kênh bấm đăng thì vẫn đăng được", async () => {
    await publish();

    expect(mocks.uploads).toHaveBeenCalled();
  });
});
