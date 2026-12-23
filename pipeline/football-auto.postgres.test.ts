import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { approveVideo, returnVideo } from "@/app/studio/actions";
import * as schema from "@/db/schema";
import { YOUTUBE_UPLOAD_RECONCILE_PREFIX } from "@/lib/constants/youtube-upload.constant";
import { EDITION_LEASE_MS } from "@/lib/football/constants/edition.constant";
import { footballSlot, latestFootballStart } from "@/lib/football/edition";
import { FootballAutoOutcome } from "@/lib/football/enums/FootballAutoOutcome.enum";
import { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import { FootballRegion } from "@/lib/football/enums/FootballRegion.enum";
import { FootballScriptStatus } from "@/lib/football/enums/FootballScriptStatus.enum";
import { NewsLang } from "@/lib/football/enums/NewsLang.enum";
import { ScriptSegmentKind } from "@/lib/football/enums/ScriptSegmentKind.enum";
import { SensitivityLevel } from "@/lib/football/enums/SensitivityLevel.enum";
import { TransferState } from "@/lib/football/enums/TransferState.enum";
import { factDossier } from "@/lib/football/script-prompts";
import { clearPromptPack, installPromptPack } from "@/lib/prompts/store";
import { reserveVideoPublish } from "@/lib/studio-publish";
import { uploadInFlightMarker } from "@/lib/youtube-reconcile";
import { buildFixturePack } from "../tests/fixtures/prompt-pack";
import { footballAuto } from "./football-auto";
import { footballDueSeries, pendingFootballVideo } from "./football-due";
import { FootballQcError } from "./football-qc-error";
import { canonicalThumbnailAssetName } from "./release";
import { readFootballReviews } from "./football-review";
import { autoPublishEligible, publishToYoutube } from "./youtube";
import { markUploadInFlight } from "./youtube-upload-state";

const TEST_DATABASE_URL = process.env.FOOTBALL_TEST_DATABASE_URL;
const ADMIN_URL = TEST_DATABASE_URL ?? "postgres://127.0.0.1/khong-dung";
const TEST_DATABASE = `auto_${Math.random().toString(36).slice(2, 10)}`;
if (!TEST_DATABASE_URL) {
  console.info("SKIP football-auto.postgres.test: đặt FOOTBALL_TEST_DATABASE_URL trỏ Postgres tạm ở localhost.");
}

const fake = vi.hoisted(() => ({
  db: null as unknown,
  collect: vi.fn(),
  produce: vi.fn(),
  render: vi.fn(),
  upload: vi.fn(),
  ensureRelease: vi.fn(),
  notify: vi.fn(),
  dispatch: vi.fn(),
  auth: vi.fn(),
  transfer: vi.fn(),
  paused: vi.fn(),
  sceneIssues: vi.fn(),
}));
vi.mock("@/lib/football/scene-checks", async (original) => ({ ...(await original<object>()), footballSceneIssues: fake.sceneIssues }));

vi.mock("@/db", () => ({ db: () => fake.db }));
vi.mock("./football-news", () => ({ collectFootballNews: fake.collect }));
vi.mock("./football-script", async (original) => ({ ...(await original<object>()), produceFootballScript: fake.produce }));
vi.mock("./football-render", () => ({ renderFootballVideo: fake.render }));
vi.mock("./football-render-voice", () => ({ vieneuSpeak: async () => ({ audio: "a.wav", seconds: 30, cues: [] }) }));
vi.mock("./release", async (original) => ({ ...(await original<object>()), ensureRelease: fake.ensureRelease, uploadAsset: fake.upload }));
vi.mock("@/lib/notify", async (original) => ({ ...(await original<object>()), notify: fake.notify, notifyDelivered: fake.notify }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: async () => undefined }));
vi.mock("@/lib/ai", () => ({ textProvider: () => ({}) }));
vi.mock("@/lib/ai/studio-pause", async (original) => ({ ...(await original<object>()), studioAiPaused: fake.paused }));
vi.mock("@/lib/youtube", async (original) => ({ ...(await original<object>()), getYoutubeAuth: fake.auth, accessToken: async () => "bearer" }));
vi.mock("./youtube-upload-transfer", () => ({ transferVideo: fake.transfer }));
vi.mock("./playlist", () => ({ addToSeriesPlaylist: async () => "pl", playlistUrl: () => "url" }));
vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: async () => true }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined, updateTag: () => undefined, unstable_cache: (run: unknown) => run }));
vi.mock("@/lib/story/videos", async (original) => ({ ...(await original<object>()), dispatchPublish: fake.dispatch }));

const TEST_CLOCK = `
  create schema testclock;
  create table testclock.clock (at timestamptz not null);
  create function testclock.clock_timestamp() returns timestamptz language sql volatile as
    'select coalesce((select at from testclock.clock limit 1), pg_catalog.clock_timestamp())';
`;

const MINUTE = 60_000;
const morning = footballSlot({ date: "2026-12-23", edition: FootballEdition.MORNING });
const at = (minutes: number) => new Date(morning.startsAt.getTime() + minutes * MINUTE);
const STORY_IDS = ["s1", "s2", "s3", "s4", "s5"];
const CONFIRMED = {
  home: "Inter Milan", away: "AC Milan", homeScore: 1, awayScore: 0, kickoff: new Date("2026-12-22T05:00:00.000Z"), league: "Serie A", sources: ["BBC", "ESPN"],
  venueKnown: true, penalties: null, day: "22/12", articleIds: ["s1a"],
};

let client: ReturnType<typeof postgres>;
let database: ReturnType<typeof drizzle<typeof schema>>;
let seriesId: number;
let singleUrl: string;
let assetCounter = 100;
let aiTurns: number;

const setClock = async (instant: Date) => {
  const text = instant.toISOString();
  await client`delete from testclock.clock`;
  await client`insert into testclock.clock values (${text}::timestamptz)`;
};
const key = () => `football_edition:${seriesId}:2026-12-23:${FootballEdition.MORNING}`;
const edition = async () => (await client`select value from app_settings where key = ${key()}`)[0]?.value;
const videoRows = () => client`select * from videos order by id`;
const onlyVideo = async () => {
  const rows = await videoRows();
  expect(rows).toHaveLength(1);

  return rows[0];
};
const sentTexts = () => fake.notify.mock.calls.map(([text]) => String(text));
const run = () => footballAuto({ seriesId });

const story = (id: string) => ({
  id, title: `Arsenal tin ${id}`, lang: NewsLang.EN, outlets: ["BBC"], publishedAt: new Date("2026-12-22T20:00:00.000Z"),
  articles: [{
    id: `${id}a`, sourceId: "bbc", outlet: "BBC", lang: NewsLang.EN, title: `Arsenal tin ${id}`, summary: "tóm tắt", url: `https://www.bbc.co.uk/sport/${id}`,
    publishedAt: new Date("2026-12-22T20:00:00.000Z"),
  }],
});
const news = ({ enough = true }: { enough?: boolean } = {}) => {
  const stories = (enough ? STORY_IDS : STORY_IDS.slice(0, 2)).map(story);
  const dossier = { topic: "Bản tin", sources: [], fetchedAt: "2026-12-23T01:00:00.000Z" };
  const window = { start: new Date("2026-12-22T11:00:00.000Z"), end: morning.startsAt };

  return { window, stories, fixtures: [], resultIds: [], confirmedResults: [CONFIRMED], dossier, enough };
};
const pick = (id: string) => ({
  id, storyIds: [id], headline: `Arsenal tin ${id}`, outlets: ["BBC"], transfer: id === "s2" ? TransferState.RUMOUR : TransferState.NONE,
  sensitivity: SensitivityLevel.NORMAL, region: FootballRegion.ENGLAND, court: false, unconfirmed: false,
});
const outcome = (status = FootballScriptStatus.READY) => {
  const picks = STORY_IDS.slice(0, 4).map(pick);
  const stories = picks.map(({ id }) => ({ kind: ScriptSegmentKind.STORY, storyIds: [id], text: `Lời của tin ${id}.` }));
  const segments = [{ kind: ScriptSegmentKind.OPENING, storyIds: [], text: "Xin chào." }, ...stories];
  const issues = status === FootballScriptStatus.REJECTED ? [{ quote: "", verdict: "khong-co", note: "Tỉ số không có nguồn", fix: "" }] : [];

  return { status, title: "Bản tin sáng 23/12", segments, content: "nội dung", outline: "1. tin", words: 100, issues, warnings: [], picks, rejected: [], skipped: [] };
};
const produceAs = (status: FootballScriptStatus) => async ({ authorize }: { authorize: () => Promise<void> }) => {
  await authorize();
  aiTurns += 1;
  await authorize();
  aiTurns += 1;

  return outcome(status);
};
const rendered = () => ({ file: "/tmp/v.mp4", thumbnail: "/tmp/t.jpg", seconds: 480, credits: "Nhạc nền: thử", musicFiles: [], scenes: [], reusedScenes: 0, timings: {} });
const storeAsset = async (...[videoId, , , name]: [number, number, string, string]) => {
  assetCounter += 1;
  const patch = JSON.stringify({ [name]: assetCounter });
  await client`update videos set assets = assets || ${patch}::text::jsonb where id = ${videoId}`;

  return assetCounter;
};

interface RenderCall {
  input: { segments: { text: string }[] };
  speak: (request: { text: string }) => Promise<unknown>;
}
const speakAll = async ({ input, speak }: RenderCall) => {
  for (const { text } of input.segments) {
    await speak({ text });
  }
};

const killCurrentJob = async () => {
  await client`update app_settings set value = value || jsonb_build_object('token', 'chet', 'heartbeatAtMs', 0) where key = ${key()}`;
};
const dieOnce = <Args extends unknown[], Result>(real: (...args: Args) => Promise<Result> | Result) => async (...args: Args) => {
  await killCurrentJob();

  return real(...args);
};

async function migrateSchema(url: string) {
  const setup = postgres(url, { max: 1, prepare: false, onnotice: () => undefined });
  const journal = JSON.parse(await readFile("drizzle/meta/_journal.json", "utf8")) as { entries: { tag: string }[] };
  for (const entry of journal.entries) {
    const migration = await readFile(`drizzle/${entry.tag}.sql`, "utf8");
    for (const statement of migration.split("--> statement-breakpoint").filter((part) => part.trim())) {
      await setup.unsafe(statement);
    }
  }
  await setup.unsafe(TEST_CLOCK);
  await setup.end();
}

const addSeries = async (values: Partial<typeof schema.series.$inferInsert> = {}) => {
  const base = { title: "BĐ", genre: "Bóng đá", channel: "bong-da", autopilot: true, autoPublish: false, premise: "p", bible: "b" };
  const [owner] = await database.insert(schema.series).values({ ...base, ...values }).returning();

  return owner.id;
};

describe.skipIf(!TEST_DATABASE_URL)("FOOTBALL-CHANNEL lát 6a: điều phối, duyệt và đăng trên Postgres thật", () => {
  beforeAll(async () => {
    const address = new URL(ADMIN_URL);
    if (!["localhost", "127.0.0.1"].includes(address.hostname)) throw new Error("Chỉ chạy trên Postgres localhost.");
    const admin = postgres(ADMIN_URL, { max: 1, prepare: false });
    await admin.unsafe(`create database ${TEST_DATABASE}`);
    await admin.end();
    address.pathname = `/${TEST_DATABASE}`;
    await migrateSchema(address.href);
    singleUrl = address.href;
    client = postgres(address.href, { max: 12, prepare: false, connection: { search_path: "testclock,public,pg_catalog" }, onnotice: () => undefined });
    database = drizzle(client, { schema });
  }, 120_000);

  afterAll(async () => {
    await client?.end();
    const admin = postgres(ADMIN_URL, { max: 1, prepare: false });
    await admin.unsafe(`drop database ${TEST_DATABASE} with (force)`);
    await admin.end();
  });

  beforeEach(async () => {
    fake.db = database;
    await client`delete from app_settings`;
    await client`delete from series`;
    seriesId = await addSeries();
    await setClock(at(5));
    vi.clearAllMocks();
    aiTurns = 0;
    installPromptPack(buildFixturePack());
    vi.stubEnv("GH_TOKEN", "");
    fake.paused.mockResolvedValue(false);
    fake.collect.mockImplementation(async () => news());
    fake.produce.mockImplementation(produceAs(FootballScriptStatus.READY));
    fake.sceneIssues.mockReturnValue([]);
    fake.render.mockImplementation(async ({ input, speak }: RenderCall) => {
      await speakAll({ input, speak });

      return rendered();
    });
    fake.ensureRelease.mockResolvedValue(7);
    fake.upload.mockImplementation(storeAsset);
    fake.notify.mockResolvedValue(true);
    fake.dispatch.mockResolvedValue(true);
    fake.auth.mockImplementation(async (channel: string) => ({ refreshToken: "r", channel, channelId: `id-${channel}` }));
    fake.transfer.mockResolvedValue("yt123");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200, headers: { location: "http://127.0.0.1/phien" } })));
  });

  it("AC-1 trọn một khung: một chương, một video chờ duyệt, có file, thumbnail, meta và QC", async () => {
    await expect(run()).resolves.toBe(FootballAutoOutcome.AWAITING_APPROVAL);

    const video = await onlyVideo();
    expect(video).toMatchObject({ status: "awaiting_approval", upload_status: "none", youtube_video_id: null, duration_sec: 480 });
    const thumbnailFile = canonicalThumbnailAssetName(video.assets);
    expect(thumbnailFile).toMatch(/^football-thumbnail-[0-9a-f-]+\.jpg$/);
    expect(Object.keys(video.assets).toSorted()).toEqual([thumbnailFile, "long.mp4", "thumbnail.jpg"]);
    expect(video.qc).toMatchObject({ decision: "approval", sourceAssetId: video.assets["long.mp4"], machinePass: true });
    expect(video.meta.title).toBe("Bản tin sáng 23/12");
    expect(video.meta.description).toContain("https://www.bbc.co.uk/sport/s1");
    expect(video.meta.description).toContain("Nhạc nền: thử");
    expect(video.meta.description).toContain("00:00 Mở đầu\n00:30 Arsenal tin s1\n01:00 Arsenal tin s2 (tin đồn)");
    expect(await edition()).toMatchObject({ status: "done", renderAttempts: 1, writeAttempts: 1 });
    expect((await edition()).usedStories).toHaveLength(4);
    expect(aiTurns).toBe(2);
    expect(sentTexts().join()).toContain(`/videos/${video.id}`);

    await expect(run()).resolves.toBe(FootballAutoOutcome.IDLE);
    expect(fake.produce).toHaveBeenCalledOnce();
    expect(await videoRows()).toHaveLength(1);
  });

  it.each([
    ["gom tin", () => fake.collect.mockImplementationOnce(dieOnce(async () => news()))],
    ["viết xong", () => fake.produce.mockImplementationOnce(dieOnce(async () => outcome()))],
    ["dựng xong", () => fake.render.mockImplementationOnce(dieOnce(async () => rendered()))],
    ["cất file dài", () => fake.upload.mockImplementationOnce(async (...args: Parameters<typeof storeAsset>) => {
      const id = await storeAsset(...args);
      await killCurrentJob();

      return id;
    })],
    ["cất thumbnail", () => fake.upload.mockImplementationOnce(storeAsset).mockImplementationOnce(dieOnce(storeAsset))],
  ])("AC-1 job chết sau bước %s rồi chạy lại: vẫn đúng một video chờ duyệt", async (_name, arrange) => {
    arrange();
    await expect(run()).resolves.toBe(FootballAutoOutcome.LOST);
    expect((await videoRows()).filter((video) => video.status === "awaiting_approval")).toEqual([]);

    await expect(run()).resolves.toBe(FootballAutoOutcome.AWAITING_APPROVAL);
    expect((await onlyVideo()).status).toBe("awaiting_approval");
    expect((await client`select count(*)::int as n from chapters`)[0].n).toBe(1);
  });

  it("AC-1 đã có kịch bản thì job sau dựng từ bản tin đã lưu, không gọi AI viết", async () => {
    fake.render.mockRejectedValueOnce(new Error("ffmpeg lỗi"));
    await expect(run()).rejects.toThrow("ffmpeg lỗi");
    expect(await edition()).toMatchObject({ status: "failed", reason: "ffmpeg lỗi" });
    expect(await onlyVideo()).toMatchObject({ status: "failed" });

    await expect(run()).resolves.toBe(FootballAutoOutcome.AWAITING_APPROVAL);
    expect(fake.produce).toHaveBeenCalledOnce();
    expect(fake.collect).toHaveBeenCalledOnce();
    const [{ input }] = fake.render.mock.calls[1];
    expect(input).toMatchObject({ title: "Bản tin sáng 23/12", date: "2026-12-23" });
    expect(input.stories).toHaveLength(4);
  });

  const tellingTheMatch = async () => {
    const done = outcome();
    const told = { kind: ScriptSegmentKind.RESULTS, storyIds: [], text: "Inter Milan thắng AC Milan một không." };

    return { ...done, segments: [...done.segments, told] };
  };

  it("tỉ số giải ngoài FPL: vào khâu viết, lưu trong bản tin để dựng lại, bản tối được báo là đã nêu", async () => {
    fake.produce.mockImplementation(tellingTheMatch);
    fake.render.mockRejectedValueOnce(new Error("ffmpeg lỗi"));
    await expect(run()).rejects.toThrow("ffmpeg lỗi");
    await run();

    const [{ confirmed }] = fake.produce.mock.calls[0];
    expect(confirmed).toEqual([expect.objectContaining({ home: "Inter Milan", homeScore: 1 })]);
    const [{ bulletin }] = await client`select dossier->'bulletin' as bulletin from chapters`;
    expect(bulletin.confirmed).toEqual([expect.objectContaining({ home: "Inter Milan", league: "Serie A" })]);
    expect((await edition()).matchKeys).toHaveLength(1);

    await client`update videos set youtube_video_id = 'yt-sang'`;
    await setClock(footballSlot({ date: "2026-12-23", edition: FootballEdition.EVENING }).startsAt);
    await run();

    expect(fake.collect.mock.calls.at(-1)?.[0].reportedMatches).toEqual((await edition()).matchKeys);
  });

  it("AC-1 hai job cùng lúc: một job làm, job kia thoát", async () => {
    const outcomes = await Promise.all([run(), run()]);

    expect(outcomes.toSorted()).toEqual([FootballAutoOutcome.AWAITING_APPROVAL, FootballAutoOutcome.IDLE].toSorted());
    expect(fake.produce).toHaveBeenCalledOnce();
    expect(await videoRows()).toHaveLength(1);
  });

  it("AC-5 thiếu tin thì bỏ khung, báo một lần, không gọi AI", async () => {
    fake.collect.mockImplementation(async () => news({ enough: false }));

    await expect(run()).resolves.toBe(FootballAutoOutcome.SKIPPED);
    await expect(run()).resolves.toBe(FootballAutoOutcome.IDLE);

    expect(fake.produce).not.toHaveBeenCalled();
    expect(await edition()).toMatchObject({ status: "skipped" });
    expect(sentTexts().filter((text) => text.includes("Bỏ"))).toHaveLength(1);
    expect(await videoRows()).toHaveLength(0);
  });

  it("AC-4 kịch bản rejected thì khung fail kèm lý do, không dựng", async () => {
    fake.produce.mockImplementation(produceAs(FootballScriptStatus.REJECTED));

    await expect(run()).resolves.toBe(FootballAutoOutcome.REJECTED);

    expect(await edition()).toMatchObject({ status: "failed", writeAttempts: 1 });
    expect((await edition()).reason).toContain("Tỉ số không có nguồn");
    expect(fake.render).not.toHaveBeenCalled();
    expect(await videoRows()).toHaveLength(0);
  });

  it("QC trượt: không vào hàng duyệt, có báo", async () => {
    fake.render.mockRejectedValueOnce(new FootballQcError(["mất phụ đề"]));

    await expect(run()).resolves.toBe(FootballAutoOutcome.QC_FAILED);

    expect(await onlyVideo()).toMatchObject({ status: "failed", upload_status: "none" });
    expect(await edition()).toMatchObject({ status: "failed" });
    expect(sentTexts().join()).toContain("mất phụ đề");
    expect(fake.upload).not.toHaveBeenCalled();
  });

  it("mất chỗ giữa chừng: dừng trước lượt AI kế, không ghi gì thêm", async () => {
    fake.produce.mockImplementationOnce(async ({ authorize }: { authorize: () => Promise<void> }) => {
      await authorize();
      aiTurns += 1;
      await killCurrentJob();
      await authorize();
      aiTurns += 1;

      return outcome();
    });

    await expect(run()).resolves.toBe(FootballAutoOutcome.LOST);

    expect(aiTurns).toBe(1);
    expect(await videoRows()).toHaveLength(0);
  });

  it("AC-6 hết hạn khi đang dựng: khung expired, video không vào hàng duyệt và không được dựng tiếp", async () => {
    fake.render.mockImplementationOnce(async () => {
      await setClock(morning.buildBy);

      return rendered();
    });

    await expect(run()).resolves.toBe(FootballAutoOutcome.LOST);

    expect(await edition()).toMatchObject({ status: "expired" });
    const video = await onlyVideo();
    expect(video.status).toBe("failed");
    expect(fake.upload).not.toHaveBeenCalled();
    await expect(run()).resolves.toBe(FootballAutoOutcome.IDLE);
  });

  it("AC-7 khoá prompt football thiếu: dừng sớm, không giữ khung, báo đúng một lần; seed xong thì chạy", async () => {
    clearPromptPack();
    const pack = Object.fromEntries(Object.entries(buildFixturePack()).filter(([name]) => !name.startsWith("football.")));
    installPromptPack(pack);

    await expect(run()).resolves.toBe(FootballAutoOutcome.PROMPTS_MISSING);
    await expect(run()).resolves.toBe(FootballAutoOutcome.PROMPTS_MISSING);

    expect(await edition()).toBeUndefined();
    expect(fake.collect).not.toHaveBeenCalled();
    expect(sentTexts().filter((text) => text.includes("prompt"))).toHaveLength(1);

    installPromptPack(buildFixturePack());
    await expect(run()).resolves.toBe(FootballAutoOutcome.AWAITING_APPROVAL);
  });

  it("tạm ngưng AI hoặc bộ không phải bóng đá thì không làm gì", async () => {
    fake.paused.mockResolvedValue(true);
    await expect(run()).resolves.toBe(FootballAutoOutcome.PAUSED);
    fake.paused.mockResolvedValue(false);
    const other = await addSeries({ genre: "chuyện đời", channel: "chuyen-doi" });
    await expect(footballAuto({ seriesId: other })).resolves.toBe(FootballAutoOutcome.IDLE);
    expect(await edition()).toBeUndefined();
    expect(fake.collect).not.toHaveBeenCalled();
  });

  it("nhịp kiểm việc: chỉ trả bộ bóng đá đang tự chạy và còn khung làm được", async () => {
    await addSeries({ genre: "chuyện đời", channel: "chuyen-doi" });
    expect(await footballDueSeries()).toEqual([seriesId]);

    await setClock(at(-30));
    expect(await footballDueSeries()).toEqual([]);

    await setClock(at(5));
    await run();
    expect(await footballDueSeries()).toEqual([]);

    await client`delete from app_settings`;
    await client`update series set autopilot = false`;
    expect(await footballDueSeries()).toEqual([]);
  });

  const produceVideo = async () => {
    await run();

    return onlyVideo();
  };

  it("AC-12 duyệt trong hạn thì đăng công khai ngay, không lịch, không Short; duyệt lần hai bị từ chối", async () => {
    const video = await produceVideo();

    await expect(approveVideo(video.id, video.assets["long.mp4"])).resolves.toMatchObject({ ok: expect.any(String) });
    expect(fake.dispatch).toHaveBeenCalledWith(video.id);
    await expect(approveVideo(video.id, video.assets["long.mp4"])).resolves.toMatchObject({ error: expect.any(String) });
    expect(fake.dispatch).toHaveBeenCalledOnce();

    await publishToYoutube(video.id, { long: import.meta.filename, longAssetId: video.assets["long.mp4"], ownerPublication: true });

    const published = await onlyVideo();
    expect(published).toMatchObject({ status: "published", upload_status: "scheduled", youtube_video_id: "yt123", youtube_short_id: null });
    expect(published.meta.companionShort).toBeUndefined();
    const [[, init]] = vi.mocked(fetch).mock.calls as unknown as [string, { body: string }][];
    const body = JSON.parse(init.body);
    expect(body.status).toMatchObject({ privacyStatus: "public", containsSyntheticMedia: true });
    expect(body.status.publishAt).toBeUndefined();
    expect(body.snippet.tags).toContain("bóng đá");
    expect(body.snippet.tags.join()).not.toContain("tiên hiệp");
  });

  it.each(["awaiting_approval", "held", "failed"])("L-0001 quá hạn đăng: mọi đường duyệt từ chối bản ở trạng thái %s", async (status) => {
    const video = await produceVideo();
    const error = status === "failed" ? "QC: approval — chờ" : null;
    await client`update videos set status = ${status}, error = ${error} where id = ${video.id}`;
    await setClock(morning.publishBy);

    await expect(approveVideo(video.id, video.assets["long.mp4"])).resolves.toMatchObject({ error: expect.stringContaining("quá hạn đăng") });
    expect(fake.dispatch).not.toHaveBeenCalled();
    expect(await onlyVideo()).toMatchObject({ upload_status: "none" });
  });

  it.each(["awaiting_approval", "held"])("L-0001 trong hạn đăng: duyệt được bản ở trạng thái %s", async (status) => {
    const video = await produceVideo();
    await client`update videos set status = ${status} where id = ${video.id}`;
    await setClock(new Date(morning.publishBy.getTime() - MINUTE));

    await expect(approveVideo(video.id, video.assets["long.mp4"])).resolves.toMatchObject({ ok: expect.any(String) });
  });

  it("AC-6 quá hạn đăng: đăng lại và publishToYoutube cũng từ chối", async () => {
    const video = await produceVideo();
    await approveVideo(video.id, video.assets["long.mp4"]);
    await setClock(morning.publishBy);

    await publishToYoutube(video.id, { long: import.meta.filename, longAssetId: video.assets["long.mp4"], ownerPublication: true });
    const declined = await onlyVideo();
    expect(declined).toMatchObject({ youtube_video_id: null, upload_status: "none" });
    expect(declined.upload_error).toContain("quá hạn đăng");
    expect(fetch).not.toHaveBeenCalled();
    await expect(reserveVideoPublish({ videoId: video.id })).rejects.toThrow("quá hạn đăng");
  });

  it("L-0001 nhịp sau hạn đăng gỡ bản chờ duyệt khỏi hàng duyệt, ghi lý do", async () => {
    const video = await produceVideo();
    await setClock(morning.publishBy);

    await run();

    const retired = await onlyVideo();
    expect(retired).toMatchObject({ id: video.id, status: "failed" });
    expect(retired.error).toContain("quá hạn đăng");
  });

  it("AC-12 autoPublish bật trên web thì bong-da vẫn chờ chủ kênh duyệt", async () => {
    vi.stubEnv("GITHUB_ACTIONS", "true");
    await client`update series set auto_publish = true where id = ${seriesId}`;
    const video = await produceVideo();
    await client`update videos set qc = qc || '{"decision":"publish"}'::jsonb where id = ${video.id}`;

    await expect(autoPublishEligible(video.id)).resolves.toBe(false);
    await client`update videos set upload_status = 'uploading' where id = ${video.id}`;
    await publishToYoutube(video.id, { long: import.meta.filename, longAssetId: video.assets["long.mp4"] });
    expect(fetch).not.toHaveBeenCalled();
    expect(await onlyVideo()).toMatchObject({ youtube_video_id: null, upload_status: "none" });
  });

  it("Trả lại video bong-da: bỏ bản này kèm lý do, không về hàng dựng, không duyệt lại được", async () => {
    const video = await produceVideo();

    await expect(returnVideo(video.id, "sai tên cầu thủ", video.assets["long.mp4"])).resolves.toMatchObject({ ok: expect.stringContaining("bỏ") });

    const dropped = await onlyVideo();
    expect(dropped).toMatchObject({ status: "failed", upload_status: "none" });
    expect(dropped.error).toContain("sai tên cầu thủ");
    await expect(approveVideo(video.id, video.assets["long.mp4"])).resolves.toMatchObject({ error: expect.any(String) });
    await expect(run()).resolves.toBe(FootballAutoOutcome.IDLE);
    expect(await onlyVideo()).toMatchObject({ status: "failed" });
  });

  const historyVideo = async () => {
    const historyId = await addSeries({ genre: "Lịch sử", channel: "lich-su", autopilot: false });
    const [chapter] = await database.insert(schema.chapters).values({ seriesId: historyId, number: 1, title: "t", outline: "o", content: "c", status: "approved" }).returning();
    const [video] = await database.insert(schema.videos).values({
      chapterId: chapter.id, status: "ready", uploadStatus: "uploading", assets: { "long.mp4": 17 },
      meta: { title: "Sử", description: "d", tags: [], shortTitle: "", shortDescription: "" },
      qc: { score: null, decision: "publish", byCriterion: {} as never, aiCoverage: 0, rounds: 0, issues: [], machinePass: true, sourceAssetId: 17, aiUnavailable: "disabled" },
    }).returning();

    return video.id;
  };

  it("AC-10 kênh YouTube lịch sử đã đổi thành bong-da thì video lich-su không đăng", async () => {
    const videoId = await historyVideo();
    fake.auth.mockImplementation(async (channel: string) => ({ refreshToken: "r", channel, channelId: "cung-mot-kenh" }));

    await publishToYoutube(videoId, { long: import.meta.filename, longAssetId: 17, ownerPublication: true });

    expect(fetch).not.toHaveBeenCalled();
    const [row] = await videoRows();
    expect(row.upload_error).toContain("bong-da");
    await expect(reserveVideoPublish({ videoId })).rejects.toThrow("bong-da");
  });

  it("AC-10 kênh lịch sử còn là kênh riêng thì đăng như cũ", async () => {
    const videoId = await historyVideo();

    await publishToYoutube(videoId, { long: import.meta.filename, longAssetId: 17, ownerPublication: true });

    expect(fetch).toHaveBeenCalled();
  });

  it("A3 đọc hạn đăng và cảnh báo biên tập của bản tin; quá hạn thì đánh dấu", async () => {
    fake.produce.mockImplementation(async () => ({ ...outcome(), warnings: ["cảnh báo một"] }));
    const video = await produceVideo();

    const open = (await readFootballReviews([video.id])).get(video.id);
    expect(open).toMatchObject({ expired: false, warnings: ["cảnh báo một"], publishBy: morning.publishBy });
    await setClock(morning.publishBy);
    expect((await readFootballReviews([video.id])).get(video.id)).toMatchObject({ expired: true });
    expect(await readFootballReviews([video.id + 1])).toEqual(new Map());
  });

  it.each(["awaiting_approval", "held", "failed"])("L-0001 Bỏ bản tin này: server nhận ở trạng thái %s, cả sau hạn đăng", async (status) => {
    const video = await produceVideo();
    const error = status === "failed" ? "QC: approval — chờ" : null;
    await client`update videos set status = ${status}, error = ${error} where id = ${video.id}`;
    await setClock(morning.publishBy);

    await expect(returnVideo(video.id, "không dùng bản này", video.assets["long.mp4"])).resolves.toMatchObject({ ok: expect.stringContaining("bỏ") });
  });

  const texts = (part: string) => sentTexts().filter((text) => text.includes(part));
  const OVERDUE = "Quá hạn đăng";
  const REMINDER = "còn dưới 1 giờ";
  const beforeDeadline = (minutes: number) => new Date(morning.publishBy.getTime() - minutes * MINUTE);

  it("M1 trận chỉ biết ngày không mang giờ đá giả vào hồ sơ soát, giữ luân lưu và sân nhà chưa rõ", async () => {
    const unclear = { ...CONFIRMED, homeScore: 1, awayScore: 1, venueKnown: false, penalties: { home: 4, away: 2 } };
    fake.collect.mockImplementation(async () => ({ ...news(), confirmedResults: [unclear] }));

    await run();

    const [request] = fake.produce.mock.calls[0];
    const dossier = factDossier({ context: request, picks: [] });
    expect(dossier).not.toContain("12:00");
    expect(dossier).toContain("22/12");
    expect(dossier).toContain("luân lưu 4-2");
    expect(dossier).toContain("không rõ sân nhà");
    const [{ bulletin }] = await client`select dossier->'bulletin' as bulletin from chapters`;
    expect(bulletin.confirmed).toEqual([expect.objectContaining({ venueKnown: false, penalties: { home: 4, away: 2 } })]);
  });

  it("M2 quá hạn mà chưa duyệt: gỡ và báo đúng một lần", async () => {
    await produceVideo();
    await setClock(morning.publishBy);

    await footballDueSeries();
    await footballDueSeries();

    expect(texts(OVERDUE)).toHaveLength(1);
    expect((await onlyVideo()).status).toBe("failed");
  });

  it("M2 bấm duyệt trong hạn nhưng đăng sau hạn: publish từ chối và báo đúng một lần", async () => {
    const video = await produceVideo();
    await setClock(beforeDeadline(1));
    await approveVideo(video.id, video.assets["long.mp4"]);
    await setClock(new Date(morning.publishBy.getTime() + MINUTE));

    await publishToYoutube(video.id, { long: import.meta.filename, longAssetId: video.assets["long.mp4"], ownerPublication: true });
    expect(texts(OVERDUE)).toHaveLength(1);
    await footballDueSeries();
    await footballDueSeries();

    expect(texts(OVERDUE)).toHaveLength(1);
  });

  it("M2 tin báo quá hạn gửi hỏng thì nhịp sau gửi lại", async () => {
    await produceVideo();
    await setClock(morning.publishBy);
    fake.notify.mockResolvedValueOnce(false);

    await footballDueSeries();
    await footballDueSeries();
    await footballDueSeries();

    expect(texts(OVERDUE)).toHaveLength(2);
  });

  it("M2 nhắc một lần khi còn khoảng một giờ; đã duyệt thì không nhắc", async () => {
    await produceVideo();
    await setClock(beforeDeadline(90));
    await footballDueSeries();
    expect(texts(REMINDER)).toEqual([]);

    await setClock(beforeDeadline(50));
    await footballDueSeries();
    await footballDueSeries();

    expect(texts(REMINDER)).toHaveLength(1);
    expect(texts(REMINDER)[0]).toContain("16:00");
  });

  const STALLED = "Lượt đăng";
  const LEASE_PAST_MINUTES = 31;
  const approvedVideo = async () => {
    const video = await produceVideo();
    await approveVideo(video.id, video.assets["long.mp4"]);

    return video;
  };
  const touchedAt = async ({ videoId, instant }: { videoId: number; instant: Date }) => {
    await client`update videos set updated_at = ${instant.toISOString()} where id = ${videoId}`;
  };
  const sweep = async (instant: Date) => {
    await setClock(instant);
    await footballDueSeries();
  };
  const publishLate = (video: Awaited<ReturnType<typeof onlyVideo>>) =>
    publishToYoutube(video.id, { long: import.meta.filename, longAssetId: video.assets["long.mp4"], ownerPublication: true });

  it("N1 đã duyệt mà lượt đăng không chạy, quá hạn: gỡ, báo một lần, lượt đến muộn tự dừng", async () => {
    const video = await approvedVideo();
    await touchedAt({ videoId: video.id, instant: at(5) });

    await sweep(morning.publishBy);
    await footballDueSeries();

    expect(await onlyVideo()).toMatchObject({ status: "failed", upload_status: "none" });
    expect(texts(OVERDUE)).toHaveLength(1);
    await publishLate(video);
    expect(fetch).not.toHaveBeenCalled();
    await expect(markUploadInFlight(video.id)).rejects.toThrow("đang được một lượt khác đăng");
  });

  it.each([
    ["đang tải thật", () => uploadInFlightMarker(new Date())],
    ["chờ đối soát", () => `${YOUTUBE_UPLOAD_RECONCILE_PREFIX} youtu.be/x`],
  ])("N1 lượt %s không bị đụng, dù quá hạn đăng hay quá 30 phút", async (_name, marker) => {
    const video = await approvedVideo();
    const error = marker();
    await client`update videos set upload_error = ${error} where id = ${video.id}`;
    await touchedAt({ videoId: video.id, instant: at(5) });

    await sweep(at(5 + LEASE_PAST_MINUTES));
    await sweep(morning.publishBy);

    expect(await onlyVideo()).toMatchObject({ status: "ready", upload_status: "uploading", upload_error: error });
    expect(texts(OVERDUE)).toEqual([]);
    expect(texts(STALLED)).toEqual([]);
  });

  it("N1 còn hạn: quá 30 phút chưa gửi file thì nhả về đăng lại được, báo một lần kèm cách bấm", async () => {
    const video = await approvedVideo();
    await touchedAt({ videoId: video.id, instant: at(5) });

    await sweep(at(5 + 29));
    expect(await onlyVideo()).toMatchObject({ upload_status: "uploading" });

    await sweep(at(5 + LEASE_PAST_MINUTES));
    await footballDueSeries();

    expect(await onlyVideo()).toMatchObject({ status: "ready", upload_status: "failed" });
    expect(texts(STALLED)).toHaveLength(1);
    expect(texts(STALLED)[0]).toContain("Đăng lại");
    expect(texts(STALLED)[0]).toContain(`/videos/${video.id}`);
    await publishLate(video);
    expect(fetch).not.toHaveBeenCalled();
    await expect(reserveVideoPublish({ videoId: video.id })).resolves.toEqual(expect.any(String));
    expect(await onlyVideo()).toMatchObject({ upload_status: "uploading" });
  });

  it("N1 giữ chỗ đăng lại làm mới mốc giờ, không bị coi là kẹt ngay", async () => {
    const video = await approvedVideo();
    await client`update videos set upload_status = 'failed'`;
    await touchedAt({ videoId: video.id, instant: new Date("2020-01-01T00:00:00.000Z") });

    await reserveVideoPublish({ videoId: video.id });

    const [{ stale }] = await client`select updated_at < '2021-01-01' as stale from videos`;
    expect(stale).toBe(false);
  });

  it("P2 chưa có file xuất thì không nhắc duyệt", async () => {
    await produceVideo();
    await client`update videos set status = 'held', assets = '{}'::jsonb`;

    await sweep(beforeDeadline(50));

    expect(texts(REMINDER)).toEqual([]);
  });

  it("M2 video đã duyệt thì không nhắc", async () => {
    const video = await produceVideo();
    await approveVideo(video.id, video.assets["long.mp4"]);
    await setClock(beforeDeadline(50));

    await footballDueSeries();

    expect(texts(REMINDER)).toEqual([]);
  });

  it("M3 tắt tự chạy vẫn gỡ và báo khung đã có, không báo khung lỡ", async () => {
    await produceVideo();
    await client`update series set autopilot = false`;
    await setClock(footballSlot({ date: "2026-12-24", edition: FootballEdition.MORNING }).buildBy);

    expect(await footballDueSeries()).toEqual([]);

    expect((await onlyVideo()).status).toBe("failed");
    expect(texts(OVERDUE)).toHaveLength(1);
    expect(texts("Lỡ")).toEqual([]);
  });

  it("M4 cảnh báo biên tập lưu trong bản tin và nằm trong tin chờ duyệt, đã escape", async () => {
    const warnings = ["Chép gần nguyên câu <A>", "Tin s5 không được đọc.", "cảnh báo ba", "cảnh báo bốn"];
    fake.produce.mockImplementation(async () => ({ ...outcome(), warnings }));

    await run();

    const [{ bulletin }] = await client`select dossier->'bulletin' as bulletin from chapters`;
    expect(bulletin.warnings).toEqual(warnings);
    const [pending] = texts("chờ duyệt");
    expect(pending).toContain("4 cảnh báo");
    expect(pending).toContain("Chép gần nguyên câu &lt;A&gt;");
    expect(pending).not.toContain("cảnh báo bốn");
  });

  it("M5 thư mục dựng chỉ giữ video đang làm: dở thì còn, xong thì xoá", async () => {
    const stale = path.resolve(".render", "football", "999999");
    await mkdir(stale, { recursive: true });
    fake.render.mockRejectedValueOnce(new Error("ffmpeg lỗi"));

    await expect(run()).rejects.toThrow("ffmpeg lỗi");

    const { id } = await onlyVideo();
    const own = path.resolve(".render", "football", String(id));
    expect(existsSync(stale)).toBe(false);
    expect(existsSync(own)).toBe(true);
    expect(await pendingFootballVideo(seriesId)).toBe(id);

    await run();

    expect(existsSync(own)).toBe(false);
    expect(await pendingFootballVideo(seriesId)).toBeNull();
  });

  it("M5 khung hết lượt dựng không còn là video đang dở", async () => {
    fake.render.mockRejectedValue(new Error("ffmpeg lỗi"));
    await expect(run()).rejects.toThrow("ffmpeg lỗi");
    await expect(run()).rejects.toThrow("ffmpeg lỗi");
    expect(await pendingFootballVideo(seriesId)).toBe((await onlyVideo()).id);

    await expect(run()).rejects.toThrow("ffmpeg lỗi");

    expect((await edition()).renderAttempts).toBe(3);
    expect(await pendingFootballVideo(seriesId)).toBeNull();
  });

  it("M5 qua giờ bắt đầu dựng muộn nhất thì không còn là video đang dở", async () => {
    fake.render.mockRejectedValueOnce(new Error("ffmpeg lỗi"));
    await expect(run()).rejects.toThrow("ffmpeg lỗi");

    await setClock(new Date(latestFootballStart({ slot: morning, scripted: true }).getTime() + MINUTE));

    expect(await pendingFootballVideo(seriesId)).toBeNull();
  });

  it("minor1 chỉ lưu khoá của trận thật sự được kể", async () => {
    await run();
    expect((await edition()).matchKeys ?? []).toEqual([]);

    await client`delete from app_settings`;
    await client`delete from series`;
    seriesId = await addSeries();
    fake.produce.mockImplementation(tellingTheMatch);

    await run();

    expect((await edition()).matchKeys).toEqual(["AC Milan|Inter Milan:22/12"]);
  });

  it("minor4 job cũ tải lên muộn không đè mã file của job đã xong", async () => {
    let wake: () => void = () => undefined;
    let started: () => void = () => undefined;
    const hanging = new Promise<void>((resolve) => { started = resolve; });
    fake.upload.mockImplementationOnce(async (...args: Parameters<typeof storeAsset>) => {
      started();
      await new Promise<void>((resolve) => { wake = resolve; });

      return storeAsset(...args);
    });
    const first = run();
    await hanging;
    await setClock(at(16));
    await expect(run()).resolves.toBe(FootballAutoOutcome.AWAITING_APPROVAL);
    wake();
    await expect(first).resolves.toBe(FootballAutoOutcome.LOST);

    const video = await onlyVideo();
    expect(video.assets["long.mp4"]).toBe(video.qc.sourceAssetId);
    await expect(approveVideo(video.id, video.assets["long.mp4"])).resolves.toMatchObject({ ok: expect.any(String) });
  });

  it("minor5 đăng lại chạy được khi pool chỉ có một kết nối", async () => {
    const video = await produceVideo();
    await approveVideo(video.id, video.assets["long.mp4"]);
    await client`update videos set upload_status = 'failed'`;
    const single = postgres(singleUrl, { max: 1, prepare: false, connection: { search_path: "testclock,public,pg_catalog" }, onnotice: () => undefined });
    fake.db = drizzle(single, { schema });
    const waited = new Promise((resolve) => { setTimeout(() => resolve("treo"), 4000); });

    const reserved = reserveVideoPublish({ videoId: video.id }).then(() => "xong");

    await expect(Promise.race([reserved, waited])).resolves.toBe("xong");
    fake.db = database;
    await single.end({ timeout: 1 });
  });

  it("minor6 QC trượt vì kế hoạch cảnh: đóng khung ngay, một tin báo", async () => {
    fake.sceneIssues.mockReturnValue(["tỉ số trên hình không có nguồn"]);
    fake.render.mockImplementation(async ({ input, speak }: RenderCall) => {
      await speakAll({ input, speak });
      throw new FootballQcError(["tỉ số trên hình không có nguồn"]);
    });

    await expect(run()).resolves.toBe(FootballAutoOutcome.QC_FAILED);
    await expect(run()).resolves.toBe(FootballAutoOutcome.IDLE);
    await footballDueSeries();

    expect(fake.render).toHaveBeenCalledOnce();
    expect(await edition()).toMatchObject({ status: "skipped" });
    expect(await onlyVideo()).toMatchObject({ status: "failed" });
    expect(texts("không có nguồn")).toHaveLength(1);
  });

  it("job chết hẳn lúc dựng, nhịp sau đã quá hạn dựng: video không kẹt ở rendering", async () => {
    fake.render.mockImplementationOnce(dieOnce(async () => rendered()));
    await run();
    await setClock(new Date(morning.buildBy.getTime() + EDITION_LEASE_MS));

    await run();

    expect((await onlyVideo()).status).toBe("failed");
  });
});
