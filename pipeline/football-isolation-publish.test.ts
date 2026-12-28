import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { series, videos } from "@/db/schema";
import { publishCompanionShort, resumableCompanion } from "./companion-short";
import { remasterVideo } from "./remaster";
import { requcVideos } from "./requc";
import { publishToYoutube } from "./youtube";

const mocks = vi.hoisted(() => ({
  genre: "Bóng đá", channel: "bong-da", status: "ready", set: vi.fn(), where: vi.fn(), slot: vi.fn(), policy: vi.fn(), bodies: [] as string[],
}));
const qc = { decision: "publish", sourceAssetId: 17, issues: [], score: 96, editorialFloor: 96, machinePass: true, aiCoverage: 1, machineProblems: [] };
const video = () => ({
  id: 1, chapterId: 5, status: mocks.status, uploadStatus: "uploading", publishAt: null, youtubeVideoId: null, qc,
  assets: { "long.mp4": 17 }, meta: { title: "Bản tin", description: "Mô tả", tags: [] },
});

function chain(rows: unknown[]): unknown {
  const target = Promise.resolve(rows);

  return new Proxy({}, { get: (_, key) => {
    if (key === "then") return target.then.bind(target);

    return (argument: unknown) => {
      if (key === "where") mocks.where(argument);

      return chain(rows);
    };
  } });
}

vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({ from: (table: unknown) => {
      if (table === videos) return chain([{ ...video(), genre: mocks.genre, channel: mocks.channel, seriesId: 1 }]);
      if (table === series) return chain([{ genre: mocks.genre, channel: mocks.channel }]);

      return chain([{ seriesId: 1, title: "t" }]);
    } }),
    update: () => ({ set: (patch: unknown) => {
      mocks.set(patch);

      return chain([{ id: 1 }]);
    } }),
  }),
}));
vi.mock("@/lib/youtube", () => ({
  accessToken: async () => "bearer", channelOfVideo: async () => mocks.channel, getYoutubeAuth: async () => ({ refreshToken: "r", channel: "c" }),
  cleanTags: () => [], noAngle: (value: string) => value, YoutubeAuthError: class extends Error {},
}));
vi.mock("./football-edition", () => ({ isFootballEditionExpired: async () => false }));
vi.mock("./schedule", () => ({ keepOrNextSlot: mocks.slot }));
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
vi.mock("./render", () => ({ shouldAutoPublish: () => false }));
vi.mock("./publish", () => ({ publishFromRelease: vi.fn() }));
vi.mock("@/lib/notify", () => ({ WEB_URL: "http://localhost", escapeHtml: String, notify: vi.fn() }));
vi.mock("@/lib/yt-units", () => ({ recordYoutubeUnits: async () => undefined }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/lib/story/life-elder-hold", () => ({ hasLifeElderRewriteHold: async () => false, hasLifeElderVideoPublicationHold: async () => false }));
vi.mock("@/lib/crew/publish-evidence", () => ({ passesPublicationReview: () => true, PUBLICATION_REVIEW_REQUIRED: "review" }));
vi.mock("@/lib/crew/qc-score", async (original) => ({ ...(await original<object>()), loadQcThresholds: async () => ({ pass: 90 }) }));
vi.mock("@/lib/crew/publish-policy", () => ({ publishPolicy: mocks.policy }));
vi.mock("./release", () => ({ downloadReleaseAsset: vi.fn(), ensureRelease: async () => 1, uploadAsset: async () => 18, canonicalLongAssetName: () => "long.mp4" }));
vi.mock("./ffmpeg", () => ({ duration: async () => 1, ffmpeg: vi.fn() }));
vi.mock("./audio-limits", () => ({ exportPeakGuard: () => "alimiter" }));
vi.mock("./crew/revision", () => ({ reviewFinalExport: async () => qc, videoQcFromRevision: () => qc }));

const dialect = new PgDialect();
const patches = () => mocks.set.mock.calls.map(([patch]) => patch as Record<string, unknown>);
const uploaded = () => patches().find((patch) => patch.youtubeVideoId);
let file = "";

beforeEach(async () => {
  vi.clearAllMocks();
  mocks.genre = "Bóng đá";
  mocks.channel = "bong-da";
  mocks.status = "ready";
  mocks.bodies = [];
  mocks.slot.mockResolvedValue(new Date("2027-01-01T12:00:00Z"));
  mocks.policy.mockResolvedValue("approve");
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  file = path.join(await mkdtemp(path.join(tmpdir(), "football-")), "long.mp4");
  await writeFile(file, "video");
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    if (init.method === "POST") {
      mocks.bodies.push(String(init.body));

      return new Response(null, { status: 200, headers: { location: "https://upload.test/s" } });
    }

    return Response.json({ id: "yt-1" });
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("duyệt video bóng đá thì công khai ngay, không Short", () => {
  it("không lấy khung ngày, không xếp companionShort; hai video cùng ngày đều lên", async () => {
    await publishToYoutube(1, { long: file, longAssetId: 17, ownerPublication: true });
    await publishToYoutube(1, { long: file, longAssetId: 17, ownerPublication: true });
    expect(mocks.slot).not.toHaveBeenCalled();
    expect(mocks.bodies.map((body) => JSON.parse(body).status.privacyStatus)).toEqual(["public", "public"]);
    expect(mocks.bodies.some((body) => body.includes("publishAt"))).toBe(false);
    expect(uploaded()).toMatchObject({ youtubeVideoId: "yt-1", publishAt: expect.any(Date) });
    expect(uploaded()).not.toHaveProperty("meta");
    expect(patches().some((patch) => patch.uploadStatus === "failed")).toBe(false);
  });

  it("không có lệnh đăng của chủ kênh thì video bóng đá không được gửi đi", async () => {
    await publishToYoutube(1, { long: file, longAssetId: 17 });

    expect(mocks.bodies).toEqual([]);
    expect(patches()).toContainEqual({ uploadStatus: "none", uploadError: expect.stringContaining("chủ kênh bấm duyệt") });
  });

  it("kênh trinh thám: chỉ đăng khi chủ kênh bấm duyệt, theo khung giờ của kênh, không kèm tag tu tiên", async () => {
    mocks.genre = "Trinh thám";
    mocks.channel = "trinh-tham";
    await publishToYoutube(1, { long: file, longAssetId: 17 });
    expect(mocks.bodies).toEqual([]);
    expect(patches()).toContainEqual({ uploadStatus: "none", uploadError: expect.stringContaining("chủ kênh bấm duyệt") });

    await publishToYoutube(1, { long: file, longAssetId: 17, ownerPublication: true });
    expect(mocks.slot).toHaveBeenCalledWith(null, "trinh-tham");
    expect(mocks.bodies).toHaveLength(1);
    expect(mocks.bodies[0]).not.toContain("tu tiên");
    expect(uploaded()).not.toHaveProperty("meta");
  });

  it("kênh trinh thám: remaster và chấm lại QC từ chối, không ghi gì", async () => {
    mocks.genre = "Trinh thám";
    mocks.channel = "trinh-tham";
    mocks.status = "held";
    await expect(remasterVideo(1)).rejects.toThrow("Kênh trinh thám");
    await requcVideos("requc:1").catch(() => undefined);
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("phản ví dụ: chuyện đời vẫn theo khung giờ và xếp companionShort", async () => {
    mocks.genre = "Chuyện đời";
    mocks.channel = "chuyen-doi";
    await publishToYoutube(1, { long: file, longAssetId: 17 });
    expect(mocks.slot).toHaveBeenCalledWith(null, "chuyen-doi");
    expect(JSON.parse(mocks.bodies[0]).status).toMatchObject({ privacyStatus: "private", publishAt: "2027-01-01T12:00:00.000Z" });
    expect(uploaded()).toHaveProperty("meta");
  });

  it("bộ thể loại khác trên kênh bóng đá cũng công khai ngay, không Short", async () => {
    mocks.genre = "Tiên hiệp";
    await publishToYoutube(1, { long: file, longAssetId: 17, ownerPublication: true });
    expect(mocks.slot).not.toHaveBeenCalled();
    expect(JSON.parse(mocks.bodies[0]).status.privacyStatus).toBe("public");
    expect(uploaded()).not.toHaveProperty("meta");
  });

  it("NOT EXISTS của Short nối đúng chương của video và xét cả kênh lẫn thể loại", () => {
    const resume = dialect.sqlToQuery(resumableCompanion as SQL);
    expect(resume.sql.replace(/\s+/g, " ")).toContain('NOT EXISTS (SELECT 1 FROM "chapters" JOIN "series" ON "series"."id" = "chapters"."series_id" WHERE "chapters"."id" = "videos"."chapter_id" AND ("series"."channel" = $1 OR "series"."genre" = $2 OR "series"."channel" = $3 OR "series"."genre" = $4))');
    expect(resume.params.slice(0, 4)).toEqual(["bong-da", "Bóng đá", "trinh-tham", "Trinh thám"]);
  });

  it("cron Short và lượt claim đều loại bộ bóng đá trong SQL", async () => {
    await publishCompanionShort(1);
    const claim = dialect.sqlToQuery(mocks.where.mock.calls[0][0] as SQL);
    const resume = dialect.sqlToQuery(resumableCompanion as SQL);
    for (const query of [claim, resume]) {
      expect(query.sql).toContain("NOT EXISTS");
      expect(query.params).toContain("Bóng đá");
    }
  });

  it.each([["remaster", () => remasterVideo(1)], ["requc", () => requcVideos("requc:1")]])("%s dùng chính sách của đúng kênh", async (_, run) => {
    mocks.status = "held";
    await run().catch(() => undefined);
    mocks.genre = "Chuyện đời";
    mocks.channel = "chuyen-doi";
    await run().catch(() => undefined);
    expect(mocks.policy.mock.calls.map(([channel]) => channel)).toEqual(["bong-da", "chuyen-doi"]);
  });
});
