import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { series, videos } from "@/db/schema";
import { notify } from "@/lib/notify";
import { publishFromRelease } from "./publish";
import { publishToYoutube } from "./youtube";

const SESSION = "https://upload.test/session-SECRET";
const RECONCILE = "CẦN ĐỐI SOÁT YOUTUBE:";
const mocks = vi.hoisted(() => ({
  row: {} as Record<string, unknown>, genre: "Bóng đá", channel: "bong-da", connected: true,
  patches: [] as Record<string, unknown>[], reject: vi.fn(), put: vi.fn(), query: vi.fn(), post: vi.fn(), events: [] as string[],
  wait: vi.fn(), rewriteHold: vi.fn(),
}));
vi.mock("./youtube-upload-wait", () => ({ waitBeforeRecheck: mocks.wait }));
const qc = { decision: "publish", sourceAssetId: 17, issues: [], score: 96, editorialFloor: 96, machinePass: true, aiCoverage: 1, machineProblems: [] };

function chain(rows: () => unknown[]): unknown {
  return new Proxy({}, { get: (_, key) => {
    if (key === "then") {
      const target = Promise.resolve(rows());

      return target.then.bind(target);
    }

    return () => chain(rows);
  } });
}

async function write(patch: Record<string, unknown>) {
  if (mocks.reject(patch)) throw new Error("ECONNRESET");
  mocks.patches.push(patch);
  mocks.events.push("write");
  Object.assign(mocks.row, patch);

  return [{ id: 1 }];
}

function updated({ patch, condition }: { patch: Record<string, unknown>; condition: SQL }) {
  const isClaim = new PgDialect().sqlToQuery(condition).sql.includes("not like");
  const held = String(mocks.row.uploadError).startsWith(RECONCILE) || Boolean(mocks.row.youtubeVideoId);
  const taken = isClaim && held;
  const written = taken ? Promise.resolve([]) : write(patch);

  return Object.assign(written, { returning: () => written });
}

vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({ from: (table: unknown) => {
      if (table === videos) return chain(() => [{ ...mocks.row, genre: mocks.genre, channel: mocks.channel, seriesId: 1 }]);
      if (table === series) return chain(() => [{ genre: mocks.genre, channel: mocks.channel }]);

      return chain(() => [{ seriesId: 1 }]);
    } }),
    update: () => ({ set: (patch: Record<string, unknown>) => ({ where: (condition: SQL) => updated({ patch, condition }) }) }),
  }),
}));
vi.mock("@/lib/youtube", () => ({
  accessToken: async () => "bearer", channelOfVideo: async () => mocks.channel,
  getYoutubeAuth: async () => mocks.connected ? { refreshToken: "r", channel: "c" } : null,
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
  async flush() {}
} }));
vi.mock("./crew", () => ({ CrewRecorder: class { async start() { return { done: async () => undefined, fail: async () => undefined }; } }, runUrl: () => null }));
vi.mock("./playlist", () => ({ addToSeriesPlaylist: async () => "pl", playlistUrl: () => "url" }));
vi.mock("./release", () => ({ downloadReleaseAsset: async (...[, target]: [number, string]) => writeFile(target, "video"), canonicalLongAssetName: () => "long.mp4", canonicalThumbnailAssetName: () => "thumbnail.jpg" }));
vi.mock("@/lib/notify", () => ({ WEB_URL: "http://localhost", escapeHtml: String, notify: vi.fn() }));
vi.mock("@/lib/yt-units", () => ({ recordYoutubeUnits: async () => undefined }));
vi.mock("@/lib/story/life-elder-hold", () => ({ hasLifeElderRewriteHold: mocks.rewriteHold, hasLifeElderVideoPublicationHold: async () => false }));
vi.mock("@/lib/crew/publish-evidence", () => ({ passesPublicationReview: () => true, PUBLICATION_REVIEW_REQUIRED: "review" }));
vi.mock("@/lib/crew/qc-score", async (original) => ({ ...(await original<object>()), loadQcThresholds: async () => ({ pass: 90 }) }));

const message = () => vi.mocked(notify).mock.calls.map(([text]) => text).join("\n");
const accepted = () => Response.json({ id: "yt-1" });
const lost = () => {
  throw new TypeError("socket hang up");
};
const badBody = () => new Response("<html>");
const unavailable = () => new Response("x", { status: 503 });
const incomplete = () => new Response(null, { status: 308 });
const received = (bytes: number) => () => new Response(null, { status: 308, headers: { range: `bytes=0-${bytes - 1}` } });
const askedToWait = (retryAfter: string) => () => new Response(null, { status: 308, headers: { range: "bytes=0-1", "retry-after": retryAfter } });
const inTurn = (...answers: (() => Response)[]) => {
  let turn = 0;

  return () => answers[Math.min(turn++, answers.length - 1)]();
};
const gone = (status: number) => () => new Response("no", { status });
let file = "";
const publish = () => publishToYoutube(1, { long: file, longAssetId: 17, ownerPublication: true });
const posts = () => mocks.post.mock.calls.length;
const everythingShown = () => JSON.stringify([mocks.patches, vi.mocked(notify).mock.calls, vi.mocked(console.warn).mock.calls, vi.mocked(console.log).mock.calls, vi.mocked(console.error).mock.calls]);

beforeEach(async () => {
  vi.clearAllMocks();
  mocks.patches = [];
  mocks.events = [];
  mocks.connected = true;
  mocks.row = {
    id: 1, chapterId: 5, status: "ready", uploadStatus: "uploading", uploadError: null, publishAt: null, youtubeVideoId: null, qc,
    assets: { "long.mp4": 17 }, meta: { title: "Bản tin", description: "Mô tả", tags: [] },
  };
  mocks.reject.mockReset().mockReturnValue(false);
  mocks.wait.mockReset().mockResolvedValue(undefined);
  mocks.rewriteHold.mockReset().mockResolvedValue(false);
  mocks.post.mockReset().mockImplementation(() => new Response(null, { status: 200, headers: { location: SESSION } }));
  mocks.put.mockReset().mockImplementation(accepted);
  mocks.query.mockReset().mockImplementation(accepted);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  file = path.join(await mkdtemp(path.join(tmpdir(), "outcome-")), "long.mp4");
  await writeFile(file, "video");
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    if (init.method === "POST") return mocks.post();
    const isQuery = (init.headers as Record<string, string>)["Content-Range"] === "bytes */5";
    mocks.events.push(isQuery ? "query" : "put");

    return isQuery ? mocks.query() : mocks.put();
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe.each([["Bóng đá", "bong-da"], ["Chuyện đời", "chuyen-doi"]])("kết cục một lượt upload (%s)", (genre, channel) => {
  beforeEach(() => {
    mocks.genre = genre;
    mocks.channel = channel;
  });

  it("thành công: ghi dấu trước PUT, không hỏi phiên, xoá dấu, báo như cũ", async () => {
    await publish();
    expect(mocks.events.slice(0, 2)).toEqual(["write", "put"]);
    expect(mocks.patches[0]).toEqual({ uploadError: expect.stringContaining(RECONCILE) });
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.row).toMatchObject({ status: "published", uploadStatus: "scheduled", uploadError: null, youtubeVideoId: "yt-1" });
    expect(message()).toContain("https://youtu.be/yt-1");
  });

  it("PUT kéo dài thì dấu được làm mới, PUT xong thì thôi", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const markers = () => mocks.patches.filter((patch) => String(patch.uploadError).startsWith(`${RECONCILE} đang tải lên, nhịp `));
    const held = Promise.withResolvers<Response>();
    mocks.put.mockImplementation(() => held.promise);
    const running = publish();
    await vi.waitFor(() => expect(mocks.put).toHaveBeenCalled());
    await vi.advanceTimersByTimeAsync(2 * 60_000 + 1000);
    expect(markers()).toHaveLength(3);
    held.resolve(accepted());
    await running;
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(markers()).toHaveLength(3);
    expect(mocks.row.uploadError).toBeNull();
    vi.useRealTimers();
  });

  it("không ghi được dấu đang tải thì không upload", async () => {
    mocks.reject.mockImplementationOnce((patch) => String(patch.uploadError).startsWith(RECONCILE));
    await publish();
    expect(mocks.put).not.toHaveBeenCalled();
    expect(mocks.row).toMatchObject({ uploadStatus: "failed", youtubeVideoId: null });
  });

  it.each([["mất phản hồi", lost], ["body hỏng", badBody], ["503", unavailable]])("upload xong nhưng %s: hỏi phiên lấy id, chỉ một bản", async (_, put) => {
    mocks.put.mockImplementation(put);
    await publish();
    expect(mocks.query).toHaveBeenCalledTimes(1);
    expect(posts()).toBe(1);
    expect(mocks.row).toMatchObject({ status: "published", uploadStatus: "scheduled", uploadError: null, youtubeVideoId: "yt-1" });
  });

  it("phiên báo 308: YouTube chưa nhận đủ, về failed và đăng lại được", async () => {
    mocks.put.mockImplementation(lost);
    mocks.query.mockImplementation(incomplete);
    await publish();
    expect(mocks.row).toMatchObject({ uploadStatus: "failed", youtubeVideoId: null });
    expect(message()).toContain("đăng tay");
    expect(String(mocks.row.uploadError)).not.toContain(RECONCILE);
  });

  it.each([
    ["đã đủ byte, đang xử lý", inTurn(received(5))],
    ["còn đang nhận thêm", inTurn(received(2), received(3))],
    ["tăng ở lần hỏi cuối", inTurn(received(2), received(2), received(2), received(3))],
    ["Range không đọc được", inTurn(() => new Response(null, { status: 308, headers: { range: "lạ" } }))],
    ["308 rồi mất liên lạc", inTurn(received(2), lost)],
  ])("phiên 308 %s: giữ chờ đối soát", async (_, query) => {
    mocks.put.mockImplementation(lost);
    mocks.query.mockImplementation(query);
    await publish();
    expect(mocks.row).toMatchObject({ uploadStatus: "uploading", youtubeVideoId: null, uploadError: expect.stringContaining(RECONCILE) });
    expect(message()).not.toContain("đăng tay");
  });

  it.each([["không Range", incomplete], ["Range thiếu byte", received(2)]])("phiên 308 đứng yên (%s): hỏi lại 3 lần rồi mới failed", async (_, query) => {
    mocks.put.mockImplementation(lost);
    mocks.query.mockImplementation(query);
    await publish();
    expect(mocks.query).toHaveBeenCalledTimes(4);
    expect(mocks.wait.mock.calls.map(([ms]) => ms)).toEqual([2000, 5000, 10_000]);
    expect(mocks.row).toMatchObject({ uploadStatus: "failed", youtubeVideoId: null });
  });

  it("phiên 308 rồi 200: lấy id như thành công", async () => {
    mocks.put.mockImplementation(lost);
    mocks.query.mockImplementation(inTurn(received(5), received(5), accepted));
    await publish();
    expect(mocks.row).toMatchObject({ status: "published", uploadStatus: "scheduled", youtubeVideoId: "yt-1", uploadError: null });
  });

  it("phiên 308 có Retry-After: chờ theo đó, có trần", async () => {
    mocks.put.mockImplementation(lost);
    mocks.query.mockImplementation(inTurn(askedToWait("7"), askedToWait("600"), askedToWait("soon"), received(2)));
    await publish();
    expect(mocks.wait.mock.calls.map(([ms]) => ms)).toEqual([7000, 30_000, 10_000]);
  });

  it("Retry-After nhỏ hơn khoảng chờ mặc định thì vẫn chờ đủ mặc định", async () => {
    mocks.put.mockImplementation(lost);
    mocks.query.mockImplementation(inTurn(askedToWait("0"), askedToWait("1"), askedToWait("0"), received(2)));
    await publish();
    expect(mocks.wait.mock.calls.map(([ms]) => ms)).toEqual([2000, 5000, 10_000]);
  });

  it.each([
    ["đang tải", { uploadError: `${RECONCILE} đang tải lên, nhịp 2026-12-23T00:00:00.000Z` }],
    ["đã lưu id", { youtubeVideoId: "yt-A" }],
  ])("lượt B bị 403 khi lượt A %s: không ghi, không báo, dừng như thua giành dấu", async (_, takenByA) => {
    mocks.post.mockImplementation(() => {
      Object.assign(mocks.row, takenByA);

      return new Response("no", { status: 403 });
    });
    const stopped = await publish().then(() => "xong", (error: Error) => error.constructor.name);
    expect(stopped).toBe("YoutubeUploadClaimed");
    expect(mocks.row).toMatchObject({ uploadStatus: "uploading", ...takenByA });
    expect(notify).not.toHaveBeenCalled();
  });

  it("lượt B bị giữ lại trước khi giành dấu thì không xoá dấu của lượt A", async () => {
    const marker = `${RECONCILE} đang tải lên, nhịp 2026-12-23T00:00:00.000Z`;
    mocks.rewriteHold.mockImplementation(async () => {
      mocks.row.uploadError = marker;

      return true;
    });
    await publish();
    expect(mocks.row).toMatchObject({ uploadStatus: "uploading", uploadError: marker });
    expect(posts()).toBe(0);
  });

  it("hai lượt cùng một video: chỉ một lượt gửi tệp, lượt thua không đụng dấu của lượt thắng", async () => {
    const held = Promise.withResolvers<Response>();
    mocks.put.mockImplementation(() => held.promise);
    const first = publish();
    const second = publish();
    const loser = await Promise.race([first, second]).then(() => "xong", (error: Error) => error.constructor.name);
    expect(loser).toBe("YoutubeUploadClaimed");
    expect(mocks.row).toMatchObject({ uploadStatus: "uploading", uploadError: expect.stringContaining("đang tải lên") });
    expect(notify).not.toHaveBeenCalled();
    held.resolve(accepted());
    await Promise.allSettled([first, second]);
    expect(mocks.put).toHaveBeenCalledTimes(1);
    expect(mocks.row).toMatchObject({ status: "published", youtubeVideoId: "yt-1" });
  });

  it.each([["404", gone(404)], ["410", gone(410)], ["403", gone(403)], ["500", gone(500)], ["đứt mạng", lost], ["200 body hỏng", badBody]])(
    "không hỏi được phiên (%s): giữ chờ đối soát, chạy lại không upload, không lộ URL phiên",
    async (_, query) => {
      mocks.put.mockImplementation(lost);
      mocks.query.mockImplementation(query);
      await publish();
      expect(mocks.row).toMatchObject({ uploadStatus: "uploading", youtubeVideoId: null, uploadError: expect.stringContaining(RECONCILE) });
      expect(message()).toContain("reconcile:1:<youtubeId|none>");
      expect(message()).not.toContain("đăng tay");
      await publish();
      expect(posts()).toBe(1);
      expect(everythingShown()).not.toContain("SECRET");
    },
  );

  it("tiến trình chết ngay sau khi ghi dấu: chạy lại không upload", async () => {
    mocks.put.mockImplementation(() => new Promise(() => undefined));
    void publish();
    await vi.waitFor(() => expect(mocks.put).toHaveBeenCalled());
    expect(mocks.row).toMatchObject({ uploadStatus: "uploading", uploadError: expect.stringContaining(RECONCILE) });
    await publish();
    expect(posts()).toBe(1);
  });

  it("chạy lại job publish khi còn dấu: job đỏ, không upload, giữ dấu", async () => {
    mocks.row.uploadError = `${RECONCILE} youtu.be/yt-1 (lỗi)`;
    await expect(publishFromRelease(1, true)).rejects.toThrow("reconcile:1:");
    expect(posts()).toBe(0);
    expect(mocks.row).toMatchObject({ uploadStatus: "uploading", uploadError: `${RECONCILE} youtu.be/yt-1 (lỗi)` });
  });

  it("lượt đăng cần đối soát làm job publish đỏ", async () => {
    mocks.put.mockImplementation(lost);
    mocks.query.mockImplementation(gone(404));
    await expect(publishFromRelease(1, true)).rejects.toThrow("reconcile:1:");
    expect(mocks.row.uploadStatus).toBe("uploading");
  });

  it("không lưu được id: Telegram ghi sẵn lệnh đối soát có id", async () => {
    mocks.reject.mockImplementation((patch) => Boolean(patch.youtubeVideoId));
    await publish();
    expect(message()).toContain("reconcile:1:yt-1");
    expect(mocks.row).toMatchObject({ uploadStatus: "uploading", uploadError: expect.stringContaining("youtu.be/yt-1") });
  });

  it("các lần ghi lại id được giãn cách", async () => {
    const times: number[] = [];
    mocks.reject.mockImplementation((patch) => {
      if (!patch.youtubeVideoId) return false;
      times.push(Date.now());

      return times.length < 3;
    });
    await publish();
    expect(times).toHaveLength(3);
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(400);
    expect(mocks.row).toMatchObject({ uploadStatus: "scheduled", youtubeVideoId: "yt-1" });
  });

  it("đã lưu id rồi mới lỗi: không ghi đè lại cột của lượt upload", async () => {
    mocks.reject.mockImplementationOnce((patch) => Boolean(patch.status === "published" && patch.youtubeVideoId));
    mocks.reject.mockImplementation((patch) => patch.status === "published" && !patch.youtubeVideoId && !patch.uploadError);
    await publish();
    expect(mocks.patches.at(-1)).toEqual({ status: "published", uploadStatus: "scheduled", uploadError: "ECONNRESET" });
  });

  it("YouTube từ chối và ghi failed lỗi một lần: ghi lại được, báo đúng", async () => {
    mocks.post.mockImplementation(() => new Response("no", { status: 403 }));
    mocks.reject.mockImplementationOnce((patch) => patch.uploadStatus === "failed");
    await publish();
    expect(mocks.row.uploadStatus).toBe("failed");
    expect(message()).toContain("đăng tay");
  });

  it("YouTube từ chối và không ghi nổi failed: báo video còn kẹt rồi ném ra", async () => {
    mocks.post.mockImplementation(() => new Response("no", { status: 403 }));
    mocks.reject.mockImplementation((patch) => patch.uploadStatus === "failed");
    await expect(publish()).rejects.toThrow("Chưa ghi được trạng thái");
    expect(message()).toContain("còn kẹt");
    expect(message()).not.toContain("sẵn sàng để đăng tay");
  });

  it("chưa kết nối YouTube: failed, không gọi YouTube", async () => {
    mocks.connected = false;
    await publish();
    expect(mocks.row.uploadStatus).toBe("failed");
    expect(posts()).toBe(0);
  });
});
