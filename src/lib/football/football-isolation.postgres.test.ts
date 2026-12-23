import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { queueVideo } from "@/lib/story/videos";
import { reserveVideoPublish } from "@/lib/studio-publish";
import { resumableCompanion } from "../../../pipeline/companion-short";
import { newFootballSeries } from "../../../pipeline/new-series";
import { publishFromRelease } from "../../../pipeline/publish";
import { claimRenderJob, reserveRenderJobs } from "../../../pipeline/render-dispatch";
import { requeueStuck } from "../../../pipeline/render-liveness";
import { holdEpisodes } from "../../../pipeline/schedule";
import { publishToYoutube } from "../../../pipeline/youtube";

const TEST_DATABASE_URL = process.env.FOOTBALL_TEST_DATABASE_URL;
const ADMIN_URL = TEST_DATABASE_URL ?? "postgres://127.0.0.1/khong-dung";
const TEST_DATABASE = `football_${Math.random().toString(36).slice(2, 10)}`;
if (!TEST_DATABASE_URL) {
  console.info("SKIP football-isolation.postgres.test: đặt FOOTBALL_TEST_DATABASE_URL trỏ Postgres tạm ở localhost.");
}

const current = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/db", () => ({ db: () => current.db }));
vi.mock("@/lib/ai/studio-pause", async (original) => ({ ...(await original<object>()), studioAiPaused: async () => false }));
vi.mock("@/lib/web-artist/routing", () => ({ isWebArtistPrimary: async () => false }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/lib/notify", () => ({ WEB_URL: "http://localhost", escapeHtml: String, notify: vi.fn() }));
vi.mock("@/lib/yt-units", () => ({ recordYoutubeUnits: async () => undefined }));
vi.mock("../../../pipeline/football-edition", () => ({ isFootballEditionExpired: async () => false }));
vi.mock("@/lib/crew/publish-evidence", async (original) => ({ ...(await original<object>()), passesPublicationReview: () => true }));
vi.mock("@/lib/youtube", async (original) => ({ ...(await original<object>()), accessToken: async () => "t", getYoutubeAuth: async () => ({ refreshToken: "r", channel: "c" }) }));
vi.mock("../../../pipeline/playlist", () => ({ addToSeriesPlaylist: async () => "pl", playlistUrl: () => "url" }));
vi.mock("next/cache", async (original) => ({ ...(await original<object>()), revalidatePath: vi.fn() }));

const CASES = [
  ["Chuyện đời", "chuyen-doi"], ["Tiên hiệp", "main"], ["Lịch sử", "lich-su"], ["Bóng đá", "bong-da"], ["Bóng đá", "main"], ["Tiên hiệp", "bong-da"],
] as const;
const name = ([genre, channel]: readonly [string, string]) => `${genre}/${channel}`;
let client: ReturnType<typeof postgres>;
let database: ReturnType<typeof drizzle<typeof schema>>;

async function makeChapter([genre, channel]: readonly [string, string]) {
  const [owner] = await database.insert(schema.series).values({ title: genre, genre, channel, premise: "p", bible: "b", autopilot: true, autoPublish: true }).returning();
  const [chapter] = await database.insert(schema.chapters).values({ seriesId: owner.id, number: 1, title: "t", outline: "o", content: "x" }).returning();

  return chapter;
}

async function makeVideo(values: typeof schema.videos.$inferInsert) {
  const [video] = await database.insert(schema.videos).values(values).returning();

  return video;
}

async function makeCombinations(values: Partial<typeof schema.videos.$inferInsert>) {
  const names = new Map<number, string>();
  for (const combination of CASES) {
    const chapter = await makeChapter(combination);
    const video = await makeVideo({ ...values, chapterId: chapter.id });
    names.set(video.id, name(combination));
  }

  return names;
}

async function rejectWrite(): Promise<never> {
  throw new Error("ECONNRESET");
}

function updateLosingYoutubeId(table: typeof schema.videos) {
  const set = (patch: Partial<typeof schema.videos.$inferInsert>) =>
    patch.youtubeVideoId ? { where: rejectWrite } : database.update(table).set(patch);

  return { set };
}

function databaseLosingYoutubeId() {
  return new Proxy(database, { get: (target, key) => {
    if (key === "update") return updateLosingYoutubeId;

    const member = Reflect.get(target, key);

    return typeof member === "function" ? member.bind(target) : member;
  } });
}

const readVideo = async (id: number) => (await database.select().from(schema.videos).where(eq(schema.videos.id, id)))[0];

describe.skipIf(!TEST_DATABASE_URL)("cách ly kênh bóng đá trên Postgres thật", () => {
  beforeAll(async () => {
    const address = new URL(ADMIN_URL);
    if (!["localhost", "127.0.0.1"].includes(address.hostname)) throw new Error("Chỉ chạy trên Postgres localhost.");
    const admin = postgres(ADMIN_URL, { max: 1, prepare: false });
    await admin.unsafe(`create database ${TEST_DATABASE}`);
    await admin.end();
    address.pathname = `/${TEST_DATABASE}`;
    client = postgres(address.href, { max: 12, prepare: false, onnotice: () => undefined });
    const journal = JSON.parse(await readFile("drizzle/meta/_journal.json", "utf8")) as { entries: { tag: string }[] };
    for (const entry of journal.entries) {
      const migration = await readFile(`drizzle/${entry.tag}.sql`, "utf8");
      for (const statement of migration.split("--> statement-breakpoint").filter((part) => part.trim())) {
        await client.unsafe(statement);
      }
    }
    database = drizzle(client, { schema });
    current.db = database;
  }, 120_000);

  afterAll(async () => {
    await client?.end();
    const admin = postgres(ADMIN_URL, { max: 1, prepare: false });
    await admin.unsafe(`drop database ${TEST_DATABASE} with (force)`);
    await admin.end();
  });

  beforeEach(async () => {
    await client.unsafe("truncate series, chapters, videos, app_settings restart identity cascade");
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(console, "table").mockImplementation(() => undefined);
    vi.stubEnv("GH_TOKEN", "");
    vi.stubEnv("GH_REPO", "");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("hàng dựng chỉ giữ chỗ video không thuộc bóng đá", async () => {
    vi.stubEnv("MAX_RENDER_JOBS", "20");
    const names = await makeCombinations({});
    const reserved = (await reserveRenderJobs()).map((id) => names.get(id));
    expect(reserved.sort()).toEqual(["Chuyện đời/chuyen-doi", "Tiên hiệp/main"]);
  });

  it("requeueStuck không đụng video bóng đá", async () => {
    const names = await makeCombinations({ status: "rendering", updatedAt: new Date(Date.now() - 60 * 3600_000) });
    await requeueStuck();
    const rows = await database.select().from(schema.videos);
    const stillRendering = rows.filter((row) => row.status === "rendering").map((row) => names.get(row.id));
    expect(stillRendering.sort()).toEqual(["Bóng đá/bong-da", "Bóng đá/main", "Tiên hiệp/bong-da"]);
  });

  it("cron Short không chọn video bóng đá", async () => {
    for (const combination of CASES) {
      const chapter = await makeChapter(combination);
      const companionShort = { status: "queued" as const, youtubeId: "y", sourceAssetId: 17 };
      const meta = { title: name(combination), description: "d", tags: [], shortTitle: "", shortDescription: "", companionShort };
      await makeVideo({ chapterId: chapter.id, status: "published", youtubeVideoId: "y", assets: { "long.mp4": 17 }, meta });
    }
    const rows = await database.select({ meta: schema.videos.meta }).from(schema.videos).where(resumableCompanion);
    expect(rows.map((row) => row.meta?.title).sort()).toEqual(["Chuyện đời/chuyen-doi", "Lịch sử/lich-su", "Tiên hiệp/main"]);
  });

  it("sáu lượt duyệt đồng thời một chương bóng đá chỉ có một video", async () => {
    const chapter = await makeChapter(["Bóng đá", "bong-da"]);
    const ids = await Promise.all(Array.from({ length: 6 }, () => queueVideo(chapter.id, { ownerApproval: true })));
    expect(new Set(ids).size).toBe(1);
    expect(await database.select().from(schema.videos)).toHaveLength(1);
  });

  it("newfootball chạy đồng thời và chạy lại chỉ có một bộ", async () => {
    await Promise.all([newFootballSeries(), newFootballSeries(), newFootballSeries()]);
    await newFootballSeries();
    expect(await database.select().from(schema.series)).toHaveLength(1);
  });

  it.each([["Bóng đá", "bong-da"], ["Chuyện đời", "chuyen-doi"]])("lưu id lỗi hẳn thì không đăng lại được, kể cả sau các vòng dọn trạng thái (%s)", async (genre, channel) => {
    const uploads = vi.fn();
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      if (init.method !== "POST") return Response.json({ id: "yt-1" });
      uploads();

      return new Response(null, { status: 200, headers: { location: "https://u.test/s" } });
    });
    const file = path.join(await mkdtemp(path.join(tmpdir(), "football-pg-")), "long.mp4");
    await writeFile(file, "x");
    const chapter = await makeChapter([genre, channel]);
    const meta = { title: "a", description: "b", tags: [], shortTitle: "", shortDescription: "" };
    const video = await makeVideo({ chapterId: chapter.id, status: "ready", uploadStatus: "uploading", assets: { "long.mp4": 17 }, meta });
    current.db = databaseLosingYoutubeId();
    await publishToYoutube(video.id, { long: file, longAssetId: 17, ownerPublication: true });
    current.db = database;

    const expectStillLocked = async () => {
      const row = await readVideo(video.id);
      expect(row.uploadStatus).toBe("uploading");
      expect(row.uploadError).toContain("youtu.be/yt-1");
      await expect(reserveVideoPublish({ videoId: video.id })).rejects.toThrow();
    };
    await expectStillLocked();
    await publishToYoutube(video.id, { long: file, longAssetId: 17, ownerPublication: true });
    await expect(publishFromRelease(video.id, true)).rejects.toThrow(`video_id = reconcile:${video.id}:`);
    await expectStillLocked();
    await holdEpisodes([video.id]);
    await claimRenderJob({ videoId: video.id, seriesId: 1, channel, episodeChapters: 0, runUrl: null });
    await expectStillLocked();
    expect(uploads).toHaveBeenCalledTimes(1);
  });
});
