import { readFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { YOUTUBE_UPLOAD_RECONCILE_PREFIX } from "@/lib/constants/youtube-upload.constant";
import { EDITION_LEASE_MS, EDITION_NOTICE_SEND_LEASE_MS, EDITION_RENDER_MS, EDITION_WRITE_MS } from "@/lib/football/constants/edition.constant";
import { footballSlot, type FootballSlot } from "@/lib/football/edition";
import { FootballClaimRefusal } from "@/lib/football/enums/FootballClaimRefusal.enum";
import { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import { FootballSlotReason } from "@/lib/football/enums/FootballSlotReason.enum";
import { toUsedStory, type FootballStory } from "@/lib/football/stories";
import type { FootballBulletinSnapshot } from "@/lib/football/edition-bulletin";
import { FootballRegion } from "@/lib/football/enums/FootballRegion.enum";
import { ScriptSegmentKind } from "@/lib/football/enums/ScriptSegmentKind.enum";
import { SensitivityLevel } from "@/lib/football/enums/SensitivityLevel.enum";
import { TransferState } from "@/lib/football/enums/TransferState.enum";
import { dossierText } from "@/lib/story/dossier";
import type { Dossier } from "@/lib/story/history-types";
import { beginFootballEdition, isFootballEditionExpired, readFootballHistory, skipFootballEdition } from "./football-edition";
import { withFootballHeartbeat } from "./football-edition-heartbeat";
import { readFootballBulletin, saveFootballScript } from "./football-edition-script";
import {
  assertFootballClaim, completeFootballEdition, failFootballEdition, heartbeatFootballEdition, saveFootballCollection, type FootballClaim,
} from "./football-edition-store";

const TEST_DATABASE_URL = process.env.FOOTBALL_TEST_DATABASE_URL;
const ADMIN_URL = TEST_DATABASE_URL ?? "postgres://127.0.0.1/khong-dung";
const TEST_DATABASE = `edition_${Math.random().toString(36).slice(2, 10)}`;
if (!TEST_DATABASE_URL) {
  console.info("SKIP football-edition.postgres.test: đặt FOOTBALL_TEST_DATABASE_URL trỏ Postgres tạm ở localhost.");
}

const current = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/db", () => ({ db: () => current.db }));

const TEST_CLOCK = `
  create schema testclock;
  create table testclock.clock (at timestamptz not null);
  create function testclock.clock_timestamp() returns timestamptz language sql volatile as
    'select coalesce((select at from testclock.clock limit 1), pg_catalog.clock_timestamp())';
`;

const MINUTE = 60_000;
const morning = footballSlot({ date: "2026-12-23", edition: FootballEdition.MORNING });
const evening = footballSlot({ date: "2026-12-23", edition: FootballEdition.EVENING });
const lastEvening = footballSlot({ date: "2026-12-22", edition: FootballEdition.EVENING });
const after = ({ instant, ms }: { instant: Date; ms: number }) => new Date(instant.getTime() + ms);
const opened = ({ slot, minutes = 0 }: { slot: FootballSlot; minutes?: number }) => after({ instant: slot.startsAt, ms: minutes * MINUTE });
const atMorning = (minutes = 0) => opened({ slot: morning, minutes });
const pastBuild = (minutes = 0) => after({ instant: morning.buildBy, ms: minutes * MINUTE });

let client: ReturnType<typeof postgres>;
let database: ReturnType<typeof drizzle<typeof schema>>;
let databaseUrl: string;
let seriesId: number;
const notify = vi.fn<(text: string) => Promise<boolean>>(async () => true);

const setClock = async (instant: Date) => {
  const text = instant.toISOString();
  await client`delete from testclock.clock`;
  await client`insert into testclock.clock values (${text}::timestamptz)`;
};
const begin = () => beginFootballEdition({ seriesId, notify });
const tick = async (instant: Date) => {
  await setClock(instant);

  return begin();
};
const claimAt = async (instant: Date) => {
  const { claim } = await tick(instant);
  expect(claim).not.toBeNull();

  return claim as FootballClaim;
};
const bulletinFor = ({ date, edition }: FootballSlot): FootballBulletinSnapshot => {
  const kickoff = new Date("2026-12-22T20:00:00.000Z");
  const result = { id: 1, kickoff, finished: true, started: true, home: "Arsenal", away: "Chelsea", homeScore: 2, awayScore: 1 };
  const pick = {
    id: "a1", storyIds: ["a1"], headline: "Tít", outlets: ["BBC"], transfer: TransferState.RUMOUR, sensitivity: SensitivityLevel.NORMAL,
    region: FootballRegion.ENGLAND, court: false, unconfirmed: true,
  };
  const segments = [{ kind: ScriptSegmentKind.STORY, storyIds: ["a1"], text: "Lời đọc" }];

  return { version: 1, date, edition, title: "Bản tin", segments, picks: [pick], results: [result], upcoming: [] };
};
const script = ({ claim, title }: { claim: FootballClaim; title: string }) => {
  const dossier = { topic: title, sources: [], fetchedAt: "2026-12-23T01:00:00.000Z" };
  const bulletin = bulletinFor(claim.slot);

  return { claim, title, outline: "o", content: "nội dung", dossier, bulletin };
};
const keyOf = (slot: FootballSlot) => `football_edition:${seriesId}:${slot.date}:${slot.edition}`;
const record = async (key: string) => (await client`select value from app_settings where key = ${key}`)[0]?.value;
const insertRecord = async ({ key, stored }: { key: string; stored: object }) => {
  const json = JSON.stringify(stored);
  await client`insert into app_settings (key, value) values (${key}, ${json}::jsonb)`;
};
const editionKeys = async () => (await client`select key from app_settings where key like 'football\\_edition:%' and key not like '%:notice' order by key`).map((row) => row.key);
const story = (url: string) => ({ titles: [url], urls: [url], official: false, publishedAt: "2026-12-22T10:00:00.000Z" });
const counts = async () => {
  const [row] = await client`select (select count(*)::int from chapters) as chapters, (select count(*)::int from videos) as videos`;

  return [row.chapters, row.videos];
};
const publish = async (videoId: number) => client`update videos set youtube_video_id = 'yt' where id = ${videoId}`;
const addSeries = async () => {
  const values = { title: "BĐ", genre: "Bóng đá", channel: "bong-da", autopilot: true, premise: "p", bible: "b" };
  const [owner] = await database.insert(schema.series).values(values).returning();

  return owner.id;
};
const sentTexts = () => notify.mock.calls.map(([text]) => text);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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

describe.skipIf(!TEST_DATABASE_URL)("FOOTBALL-CHANNEL lát 3: khung trên Postgres thật", () => {
  beforeAll(async () => {
    const address = new URL(ADMIN_URL);
    if (!["localhost", "127.0.0.1"].includes(address.hostname)) throw new Error("Chỉ chạy trên Postgres localhost.");
    const admin = postgres(ADMIN_URL, { max: 1, prepare: false });
    await admin.unsafe(`create database ${TEST_DATABASE}`);
    await admin.end();
    address.pathname = `/${TEST_DATABASE}`;
    databaseUrl = address.href;
    await migrateSchema(databaseUrl);
    client = postgres(databaseUrl, { max: 12, prepare: false, connection: { search_path: "testclock,public,pg_catalog" } });
    database = drizzle(client, { schema });
  }, 120_000);

  afterAll(async () => {
    await client?.end();
    const admin = postgres(ADMIN_URL, { max: 1, prepare: false });
    await admin.unsafe(`drop database ${TEST_DATABASE} with (force)`);
    await admin.end();
  });

  beforeEach(async () => {
    current.db = database;
    await client`delete from testclock.clock`;
    await client`delete from app_settings`;
    await client`delete from series`;
    seriesId = await addSeries();
    notify.mockReset();
    notify.mockResolvedValue(true);
  });

  it("AC-1 tám job cùng claim, đúng một thắng", async () => {
    await setClock(atMorning());
    const results = await Promise.all(Array.from({ length: 8 }, begin));
    expect(results.filter((result) => result.claim)).toHaveLength(1);
    expect(results.filter((result) => result.refusal === FootballClaimRefusal.BUSY)).toHaveLength(7);
    expect(await record(keyOf(morning))).toMatchObject({ status: "claimed", writeAttempts: 1, renderAttempts: 0, chapterId: null });
  });

  it("AC-6 trước mốc, không đủ giờ viết và dựng, quá hạn dựng: không tạo khung", async () => {
    const tooLate = after({ instant: morning.buildBy, ms: 1000 - EDITION_WRITE_MS - EDITION_RENDER_MS });
    const cases = [
      { at: after({ instant: morning.startsAt, ms: -1000 }), reason: FootballSlotReason.BEFORE_SLOT },
      { at: tooLate, reason: FootballSlotReason.TOO_LATE },
      { at: pastBuild(-10), reason: FootballSlotReason.TOO_LATE },
      { at: morning.buildBy, reason: FootballSlotReason.SLOT_EXPIRED },
    ];
    for (const { at, reason } of cases) {
      expect(await tick(at)).toEqual({ claim: null, refusal: null, slotReason: reason });
    }
    expect(await editionKeys()).toEqual([]);
  });

  it("AC-6 sau nửa đêm: khung tối hôm trước expired, không tạo khung mới", async () => {
    const claim = await claimAt(opened({ slot: evening }));
    expect((await tick(after({ instant: evening.buildBy, ms: 30 * MINUTE }))).claim).toBeNull();
    expect(await editionKeys()).toEqual([claim.key]);
    expect(await record(claim.key)).toMatchObject({ status: "expired", token: null });
    await expect(saveFootballScript(script({ claim, title: "trễ" }))).rejects.toThrow(claim.key);
    expect(await counts()).toEqual([0, 0]);
  });

  it("AC-6 bản sáng hết hạn không chặn bản tối; job cũ quá hạn không ghi được dù chưa quét", async () => {
    const claim = await claimAt(atMorning());
    await setClock(morning.buildBy);
    expect(await heartbeatFootballEdition(claim)).toBe(false);
    await expect(saveFootballScript(script({ claim, title: "trễ" }))).rejects.toThrow(claim.key);
    expect((await claimAt(opened({ slot: evening }))).key).toBe(keyOf(evening));
    expect(await record(keyOf(morning))).toMatchObject({ status: "expired" });
  });

  it("M1 job chết sau kịch bản: job sau lấy lại và làm tiếp đúng chương đó", async () => {
    const first = await claimAt(atMorning());
    const saved = await saveFootballScript(script({ claim: first, title: "bản sáng" }));
    expect(await record(first.key)).toMatchObject({ status: "scripted", writeAttempts: 1, renderAttempts: 1 });
    const leaseEnd = after({ instant: morning.startsAt, ms: EDITION_LEASE_MS });
    expect((await tick(after({ instant: leaseEnd, ms: -1000 }))).refusal).toBe(FootballClaimRefusal.BUSY);
    const second = await claimAt(leaseEnd);
    expect(second.record).toMatchObject({ status: "scripted", renderAttempts: 2, chapterId: saved.chapterId, videoId: saved.videoId });
    expect(await saveFootballScript(script({ claim: second, title: "khác" }))).toEqual(saved);
    expect(await counts()).toEqual([1, 1]);
    const [chapter] = await database.select().from(schema.chapters);
    const [video] = await database.select().from(schema.videos);
    expect(chapter).toMatchObject({ id: saved.chapterId, number: 1, title: "bản sáng", status: "approved" });
    expect(video).toMatchObject({ id: saved.videoId, chapterId: saved.chapterId, status: "queued" });
  });

  it("M1 viết hỏng hai lần rồi đạt vẫn còn đủ ba lượt dựng; hết lượt dựng thì chặn", async () => {
    for (const minute of [0, 1]) {
      const claim = await claimAt(atMorning(minute));
      await failFootballEdition({ claim, reason: "viết hỏng" });
    }
    const written = await claimAt(atMorning(2));
    await saveFootballScript(script({ claim: written, title: "a" }));
    await failFootballEdition({ claim: written, reason: "dựng hỏng 1" });
    for (const [minute, attempts] of [[3, 2], [4, 3]]) {
      const claim = await claimAt(atMorning(minute));
      expect(claim.record).toMatchObject({ status: "scripted", writeAttempts: 3, renderAttempts: attempts, reason: null });
      await failFootballEdition({ claim, reason: "dựng hỏng" });
    }
    expect((await tick(atMorning(5))).refusal).toBe(FootballClaimRefusal.ATTEMPTS_EXHAUSTED);
    expect(await counts()).toEqual([1, 1]);
  });

  it("M1 lượt viết thứ 4 bị chặn và báo đúng một lần", async () => {
    for (const minute of [0, 1, 2]) {
      const claim = await claimAt(atMorning(minute));
      await failFootballEdition({ claim, reason: "nguồn hỏng <x>" });
    }
    for (const minute of [3, 4, 5]) {
      expect((await tick(atMorning(minute))).refusal).toBe(FootballClaimRefusal.ATTEMPTS_EXHAUSTED);
    }
    await tick(morning.buildBy);
    expect(sentTexts()).toEqual([expect.stringContaining("nguồn hỏng &lt;x&gt;")]);
  });

  it("M1 ba job chết im: lease lần ba còn sống thì bận, hết lease thì báo một lần", async () => {
    for (const minute of [0, 10, 20]) await claimAt(atMorning(minute));
    expect((await tick(atMorning(29))).refusal).toBe(FootballClaimRefusal.BUSY);
    expect(notify).not.toHaveBeenCalled();
    await setClock(atMorning(30));
    await Promise.all([begin(), begin(), begin()]);
    expect(sentTexts()).toEqual([expect.stringContaining("hết lượt")]);
  });

  it("M4 sát hạn: khung có kịch bản vẫn làm tiếp, khung chưa có thì không", async () => {
    const resumeAt = after({ instant: morning.buildBy, ms: -EDITION_RENDER_MS });
    const first = await claimAt(atMorning());
    await failFootballEdition({ claim: first, reason: "x" });
    expect((await tick(resumeAt)).claim).toBeNull();
    const second = await claimAt(atMorning(1));
    await saveFootballScript(script({ claim: second, title: "a" }));
    await failFootballEdition({ claim: second, reason: "x" });
    expect((await claimAt(resumeAt)).record.chapterId).not.toBeNull();
  });

  it("nhịp tim giữ lease: job còn sống không bị lấy mất", async () => {
    const claim = await claimAt(atMorning());
    await setClock(atMorning(8));
    expect(await heartbeatFootballEdition(claim)).toBe(true);
    expect((await tick(atMorning(15))).refusal).toBe(FootballClaimRefusal.BUSY);
  });

  it("M2 mất chỗ giữa chừng: kiểm quyền ném lỗi, signal bị abort, việc kết thúc bằng lỗi", async () => {
    const claim = await claimAt(atMorning());
    let seen: AbortSignal | undefined;
    const work = async (signal: AbortSignal) => {
      seen = signal;
      await assertFootballClaim(claim);
      await claimAt(after({ instant: morning.startsAt, ms: EDITION_LEASE_MS }));
      await expect(assertFootballClaim(claim)).rejects.toThrow(claim.key);

      return "viết xong";
    };
    await expect(withFootballHeartbeat({ claim, work })).rejects.toThrow(claim.key);
    expect(seen?.aborted).toBe(true);
  });

  it("M2 việc tự đóng khung trong lúc giữ nhịp thì trả kết quả bình thường", async () => {
    const claim = await claimAt(atMorning());
    const work = async () => {
      await saveFootballScript(script({ claim, title: "a" }));
      await completeFootballEdition(claim);

      return "xong";
    };
    await expect(withFootballHeartbeat({ claim, work })).resolves.toBe("xong");
  });

  it("token cũ ghi bị từ chối sau khi job khác lấy lại", async () => {
    const stale = await claimAt(atMorning());
    const fresh = await claimAt(atMorning(20));
    expect(await heartbeatFootballEdition(stale)).toBe(false);
    await expect(saveFootballCollection({ claim: stale, usedStories: [], resultIds: [1] })).rejects.toThrow(stale.key);
    await expect(saveFootballScript(script({ claim: stale, title: "cũ" }))).rejects.toThrow(stale.key);
    await expect(failFootballEdition({ claim: stale, reason: "lỗi cũ" })).rejects.toThrow(stale.key);
    await expect(skipFootballEdition({ claim: stale, reason: "cũ", notify })).rejects.toThrow(stale.key);
    await saveFootballScript(script({ claim: fresh, title: "mới" }));
    await completeFootballEdition(fresh);
    await expect(completeFootballEdition(stale)).rejects.toThrow(stale.key);
    expect(await counts()).toEqual([1, 1]);
    expect(notify).not.toHaveBeenCalled();
  });

  it("trạng thái đi claimed, collected, scripted, done; minor 4 gọi xong lần nữa không lỗi", async () => {
    const claim = await claimAt(atMorning());
    await expect(completeFootballEdition(claim)).rejects.toThrow(claim.key);
    await saveFootballCollection({ claim, usedStories: [story("a")], resultIds: [5] });
    expect(await record(claim.key)).toMatchObject({ status: "collected", usedStories: [story("a")], resultIds: [5] });
    await saveFootballScript(script({ claim, title: "s" }));
    await expect(saveFootballCollection({ claim, usedStories: [], resultIds: [] })).rejects.toThrow(claim.key);
    await completeFootballEdition(claim);
    await completeFootballEdition(claim);
    await expect(failFootballEdition({ claim, reason: "x" })).rejects.toThrow(claim.key);
    expect(await record(claim.key)).toMatchObject({ status: "done", usedStories: [story("a")] });
    expect((await tick(atMorning(60))).refusal).toBe(FootballClaimRefusal.FINISHED);
  });

  it("AC-5 thiếu tin: skipped, báo đúng một lần qua nhiều nhịp", async () => {
    const claim = await claimAt(atMorning());
    await skipFootballEdition({ claim, reason: "chỉ có 3 tin", notify });
    for (const minute of [5, 30, 60]) {
      expect((await tick(atMorning(minute))).refusal).toBe(FootballClaimRefusal.FINISHED);
    }
    expect(sentTexts()).toEqual([expect.stringContaining("chỉ có 3 tin")]);
  });

  it("AC-5 gửi hỏng thì nhịp sau gửi lại, gửi được rồi thì thôi", async () => {
    notify.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error("mạng"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const claim = await claimAt(atMorning());
    await skipFootballEdition({ claim, reason: "thiếu tin", notify });
    for (const minute of [5, 10, 15]) await tick(atMorning(minute));
    expect(notify).toHaveBeenCalledTimes(3);
    warn.mockRestore();
  });

  it("minor 2 tiến trình chết lúc đang gửi: hết hạn đang gửi thì gửi lại", async () => {
    const claim = await claimAt(atMorning());
    notify.mockImplementationOnce(() => new Promise<boolean>(() => undefined));
    void skipFootballEdition({ claim, reason: "thiếu tin", notify });
    await vi.waitFor(() => expect(notify).toHaveBeenCalledTimes(1));
    const leaseEnd = after({ instant: morning.startsAt, ms: EDITION_NOTICE_SEND_LEASE_MS });
    await tick(after({ instant: leaseEnd, ms: -1000 }));
    expect(notify).toHaveBeenCalledTimes(1);
    await tick(leaseEnd);
    await tick(after({ instant: leaseEnd, ms: EDITION_NOTICE_SEND_LEASE_MS * 2 }));
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("M6 job chết một lần rồi quá hạn: báo một lần", async () => {
    await claimAt(atMorning());
    await tick(morning.buildBy);
    await tick(pastBuild(60));
    expect(sentTexts()).toEqual([expect.stringContaining(morning.date)]);
  });

  it("M6 khung lỡ hẳn vì không có nhịp nào: báo một lần", async () => {
    await tick(atMorning(-60));
    await tick(pastBuild(60));
    await tick(pastBuild(90));
    expect(sentTexts()).toEqual([expect.stringContaining("Lỡ")]);
    expect(sentTexts()[0]).toContain(morning.date);
  });

  it("M6 không báo cho các khung trước khi bộ bật tự chạy, kể cả sau khi tắt rồi bật lại", async () => {
    await tick(pastBuild(60));
    await tick(pastBuild(90));
    expect(notify).not.toHaveBeenCalled();
    await client`update series set autopilot = false`;
    await tick(pastBuild(100));
    await client`update series set autopilot = true`;
    await tick(opened({ slot: evening, minutes: -60 }));
    await tick(after({ instant: evening.buildBy, ms: MINUTE }));
    expect(sentTexts()).toEqual([expect.stringContaining("Lỡ")]);
    expect(sentTexts()[0]).toContain("tối");
  });

  it("M5 bản ghi hỏng chỉ khoá đúng khung đó, báo một lần, không bị ghi đè", async () => {
    const broken = { status: "claimed", writeAttempts: "x", expiresAtMs: "y" };
    await insertRecord({ key: keyOf(morning), stored: broken });
    for (const minute of [0, 5]) {
      expect((await tick(atMorning(minute))).refusal).toBe(FootballClaimRefusal.CORRUPT);
    }
    expect(sentTexts()).toEqual([expect.stringContaining(keyOf(morning))]);
    expect((await claimAt(opened({ slot: evening }))).key).toBe(keyOf(evening));
    expect(await record(keyOf(morning))).toEqual(broken);
  });

  it("M5 bản ghi hỏng quá 7 ngày không được đọc tới", async () => {
    const old = footballSlot({ date: "2026-12-10", edition: FootballEdition.MORNING });
    await insertRecord({ key: keyOf(old), stored: { status: "done" } });
    expect((await claimAt(atMorning())).key).toBe(keyOf(morning));
    expect(notify).not.toHaveBeenCalled();
  });

  it("minor 7 dọn khoá cũ hơn 30 ngày của đúng bộ", async () => {
    const other = seriesId + 1000;
    const stale = `football_edition:${seriesId}:2026-11-22:sang`;
    const kept = [`football_edition:${seriesId}:2026-11-23:sang`, `football_edition:${other}:2026-11-01:sang`, "other:2026-01-01"];
    for (const key of [stale, `${stale}:notice`, ...kept]) await insertRecord({ key, stored: { status: "done" } });
    await tick(atMorning(-60));
    const keys = (await client`select key from app_settings`).map((row) => row.key);
    expect(keys).not.toContain(stale);
    expect(keys).not.toContain(`${stale}:notice`);
    expect(keys).toEqual(expect.arrayContaining(kept));
  });

  it("minor 6 bộ không phải bong-da hoặc autopilot tắt thì không giữ khung; chạy tay thì được", async () => {
    await setClock(atMorning());
    await client`update series set channel = 'main'`;
    expect((await begin()).refusal).toBe(FootballClaimRefusal.NOT_FOOTBALL);
    await client`update series set channel = 'bong-da', autopilot = false`;
    expect((await begin()).refusal).toBe(FootballClaimRefusal.AUTOPILOT_OFF);
    expect(await editionKeys()).toEqual([]);
    const manual = await beginFootballEdition({ seriesId, notify, manual: true });
    expect(manual.claim?.key).toBe(keyOf(morning));
  });

  it("chương bị xoá: đóng khung ngay, báo một lần, không đốt lượt dựng, khung khác vẫn được giữ trong cùng nhịp", async () => {
    const claim = await claimAt(atMorning());
    await saveFootballScript(script({ claim, title: "a" }));
    await client`delete from chapters`;
    await expect(saveFootballScript(script({ claim, title: "b" }))).rejects.toThrow("đã bị xoá");
    await failFootballEdition({ claim, reason: "x" });
    await setClock(atMorning(1));
    const next = await beginFootballEdition({ seriesId, notify, comedy: true });
    expect(next.claim?.slot.edition).toBe(FootballEdition.COMEDY);
    expect(await record(claim.key)).toMatchObject({ status: "skipped", renderAttempts: 1, reason: expect.stringContaining("đã bị xoá") });
    await beginFootballEdition({ seriesId, notify, comedy: true });
    expect(sentTexts().filter((text) => text.includes("đã bị xoá"))).toHaveLength(1);
  });

  it("bản ghi có số lẻ hoặc quá lớn không làm nhịp ném lỗi SQL", async () => {
    const base = { status: "claimed", chapterId: null, videoId: null };
    const stored = [
      { ...base, writeAttempts: 1.5, heartbeatAtMs: 1.5, expiresAtMs: 1e30 },
      { ...base, writeAttempts: 1e30, heartbeatAtMs: 1e30, expiresAtMs: 1.5 },
    ];
    await insertRecord({ key: keyOf(lastEvening), stored: stored[0] });
    await insertRecord({ key: keyOf(footballSlot({ date: "2026-12-22", edition: FootballEdition.MORNING })), stored: stored[1] });
    expect((await claimAt(atMorning())).key).toBe(keyOf(morning));
  });

  it("khung expired giữ lại video còn queued chưa có file; video đã có file hoặc chờ duyệt không bị đụng", async () => {
    const saved = [];
    for (const slot of [lastEvening, morning, evening]) {
      const claim = await claimAt(opened({ slot }));
      saved.push(await saveFootballScript(script({ claim, title: slot.edition })));
    }
    const [bare, filed, waiting] = saved;
    await client`update videos set status = 'queued', error = null where id = ${bare.videoId}`;
    await client`update videos set status = 'queued', error = null, assets = '{"v.mp4":1}'::jsonb where id = ${filed.videoId}`;
    await client`update videos set status = 'awaiting_approval' where id = ${waiting.videoId}`;
    await tick(after({ instant: evening.buildBy, ms: MINUTE }));
    const rows = await client`select id, status, error from videos order by id`;
    expect(rows.map((row) => row.status)).toEqual(["held", "queued", "awaiting_approval"]);
    expect(rows[0].error).toContain("quá hạn");
    expect(bare.videoId).toBe(rows[0].id);
  });

  it("nghỉ hơn một ngày không có nhịp: báo gộp đúng một tin, gửi hỏng thì gửi lại", async () => {
    await tick(atMorning(-60));
    const back = after({ instant: morning.buildBy, ms: 8 * 24 * 60 * MINUTE });
    notify.mockResolvedValueOnce(false);
    await tick(back);
    await tick(after({ instant: back, ms: 30 * MINUTE }));
    await tick(after({ instant: back, ms: 60 * MINUTE }));
    expect(notify).toHaveBeenCalledTimes(2);
    expect(new Set(sentTexts()).size).toBe(1);
    expect(sentTexts()[0]).toContain("không có nhịp nào chạy kịp giờ");
    expect(sentTexts()[0]).toContain(morning.date);
    expect(sentTexts()[0]).toContain("2026-12-31");
  });

  it("lần đầu bật tập hài không báo lỡ các tập trước đó", async () => {
    const stored = { sinceMs: after({ instant: morning.startsAt, ms: -7 * 24 * 60 * MINUTE }).getTime(), lastTickMs: atMorning(-60).getTime() };
    await insertRecord({ key: `football_since:${seriesId}`, stored });
    await setClock(atMorning());
    await beginFootballEdition({ seriesId, notify, comedy: true });
    expect(sentTexts().filter((text) => text.includes("tập hài"))).toEqual([]);
    expect(sentTexts().length).toBeGreaterThan(0);
  });

  it.each([
    ["đang upload", { uploadStatus: "uploading" as const }],
    ["chờ đối soát", { uploadStatus: "failed" as const, uploadError: `${YOUTUBE_UPLOAD_RECONCILE_PREFIX} mất phản hồi` }],
  ])("video %s tính là tin đã dùng dù quá hạn đăng", async (_name, patch) => {
    const yesterday = await claimAt(opened({ slot: lastEvening }));
    await saveFootballCollection({ claim: yesterday, usedStories: [story("a")], resultIds: [1] });
    const saved = await saveFootballScript(script({ claim: yesterday, title: "a" }));
    await completeFootballEdition(yesterday);
    const tonight = await claimAt(opened({ slot: evening }));
    expect((await readFootballHistory(tonight)).used).toEqual([]);
    await database.update(schema.videos).set(patch).where(eq(schema.videos.id, saved.videoId));
    expect((await readFootballHistory(tonight)).used).toEqual([story("a")]);
  });

  it("minor 1 quá hạn trong lúc chờ khoá thì không lưu (đồng hồ thật)", async () => {
    const real = postgres(databaseUrl, { max: 4, prepare: false });
    current.db = drizzle(real, { schema });
    const now = Date.now();
    const slot = { ...morning, startsAt: new Date(now - 1000), buildBy: new Date(now + 1000), publishBy: new Date(now + 5000) };
    const stored = {
      status: "claimed", token: "tk", heartbeatAtMs: now, writeAttempts: 1, renderAttempts: 0, startsAtMs: now - 1000, expiresAtMs: now + 1000,
      chapterId: null, videoId: null, usedStories: [], resultIds: [], reason: null,
    };
    await insertRecord({ key: keyOf(slot), stored });
    const holder = real.begin(async (held) => {
      await held`select 1 from series where id = ${seriesId} for update`;
      await sleep(2000);
    });
    await sleep(200);
    const claim = { key: keyOf(slot), seriesId, slot, token: "tk", record: stored } as unknown as FootballClaim;
    try {
      await expect(saveFootballScript(script({ claim, title: "trễ" }))).rejects.toThrow(claim.key);
      expect(await counts()).toEqual([0, 0]);
    } finally {
      await holder;
      await real.end();
    }
  }, 20_000);

  it("hai khung lưu kịch bản cùng lúc không trùng số chương", async () => {
    const claim = await claimAt(atMorning());
    const key = keyOf(evening);
    const stored = await record(claim.key);
    await insertRecord({ key, stored: { ...stored, token: "khac" } });
    const twin = { ...claim, key, token: "khac" };
    await Promise.all([saveFootballScript(script({ claim, title: "a" })), saveFootballScript(script({ claim: twin, title: "b" }))]);
    const numbers = await client`select number from chapters order by number`;
    expect(numbers.map((chapter) => chapter.number)).toEqual([1, 2]);
    expect(await counts()).toEqual([2, 2]);
  });

  it("một khung gọi lưu hai lần cùng lúc chỉ ra một chương và một video", async () => {
    const claim = await claimAt(atMorning());
    const request = script({ claim, title: "a" });
    const [left, right] = await Promise.all([saveFootballScript(request), saveFootballScript(request)]);
    expect(left).toEqual(right);
    expect(await counts()).toEqual([1, 1]);
  });

  it("cập nhật khung hỏng thì chương và video cùng rollback", async () => {
    const claim = await claimAt(atMorning());
    await client.unsafe(`
      create function public.reject_scripted() returns trigger language plpgsql as
        'begin if new.value->>''status'' = ''scripted'' then raise exception ''chặn''; end if; return new; end';
      create trigger reject_scripted before update on public.app_settings for each row execute function public.reject_scripted();
    `);
    try {
      await expect(saveFootballScript(script({ claim, title: "a" }))).rejects.toThrow();
      expect(await counts()).toEqual([0, 0]);
    } finally {
      await client.unsafe("drop trigger reject_scripted on public.app_settings; drop function public.reject_scripted()");
    }
  });

  it("bộ không còn thuộc bóng đá thì không tạo chương", async () => {
    const claim = await claimAt(atMorning());
    await client`update series set channel = 'main', genre = 'Tiên hiệp'`;
    await expect(saveFootballScript(script({ claim, title: "a" }))).rejects.toThrow("bóng đá");
    expect(await counts()).toEqual([0, 0]);
  });

  it("M7 lịch sử: bản đã đăng tính, bản quá hạn đăng và bản hết lượt không tính; id tin còn nguyên", async () => {
    const source = { id: "abc12345", articles: [{ title: "t", url: "u" }], publishedAt: new Date("2026-12-22T10:00:00.000Z") };
    const used = toUsedStory(source as unknown as FootballStory);
    const yesterday = await claimAt(opened({ slot: lastEvening }));
    await saveFootballCollection({ claim: yesterday, usedStories: [used], resultIds: [1] });
    const saved = await saveFootballScript(script({ claim: yesterday, title: "hôm trước" }));
    await completeFootballEdition(yesterday);
    const today = await claimAt(atMorning());
    await saveFootballCollection({ claim: today, usedStories: [story("b")], resultIds: [2] });
    await saveFootballScript(script({ claim: today, title: "sáng" }));
    await failFootballEdition({ claim: today, reason: "x" });
    for (const minute of [1, 2]) await failFootballEdition({ claim: await claimAt(atMorning(minute)), reason: "x" });
    const tonight = await claimAt(opened({ slot: evening }));
    expect(await readFootballHistory(tonight)).toEqual({ used: [], reportedResults: undefined, lastEditionAt: undefined });
    await publish(saved.videoId);
    const history = await readFootballHistory(tonight);
    expect(history).toEqual({ used: [used], reportedResults: [1], lastEditionAt: lastEvening.startsAt });
    expect(history.used[0].id).toBe("abc12345");
  });

  it("bản tin lưu cùng chương trong một giao dịch và job lấy lại đọc đủ để dựng", async () => {
    const first = await claimAt(atMorning());
    const request = script({ claim: first, title: "a" });
    await saveFootballScript(request);
    const [chapter] = await database.select().from(schema.chapters);
    expect(chapter.dossier).toMatchObject({ topic: "a", sources: [], bulletin: { version: 1, results: [{ kickoff: "2026-12-22T20:00:00.000Z" }] } });
    expect(dossierText(chapter.dossier as Dossier)).toBe("");
    const second = await claimAt(atMorning(20));
    expect(await readFootballBulletin(second)).toEqual(request.bulletin);
    await expect(readFootballBulletin(first)).rejects.toThrow(first.key);
  });

  it("bản tin sai thì không tạo chương; thiếu hoặc hỏng khi đọc thì báo lỗi rõ", async () => {
    const claim = await claimAt(atMorning());
    const request = script({ claim, title: "a" });
    await expect(saveFootballScript({ ...request, bulletin: { ...request.bulletin, segments: [] } })).rejects.toThrow("Bản tin");
    expect(await counts()).toEqual([0, 0]);
    await expect(readFootballBulletin(claim)).rejects.toThrow(claim.key);
    await saveFootballScript(request);
    await client`update chapters set dossier = jsonb_set(dossier, '{bulletin,segments}', '[]'::jsonb)`;
    await expect(readFootballBulletin(claim)).rejects.toThrow("Bản tin đã lưu");
    await client`update chapters set dossier = dossier - 'bulletin'`;
    await expect(readFootballBulletin(claim)).rejects.toThrow("Bản tin đã lưu");
  });

  it("M3 isFootballEditionExpired theo hạn đăng; thiếu bản ghi thì chặn", async () => {
    const claim = await claimAt(opened({ slot: evening, minutes: 60 }));
    const saved = await saveFootballScript(script({ claim, title: "a" }));
    await completeFootballEdition(claim);
    await setClock(after({ instant: evening.publishBy, ms: -1000 }));
    expect(await isFootballEditionExpired(saved)).toBe(false);
    await setClock(evening.publishBy);
    expect(await isFootballEditionExpired(saved)).toBe(true);
    await setClock(opened({ slot: evening, minutes: 90 }));
    await client`delete from app_settings`;
    expect(await isFootballEditionExpired(saved)).toBe(true);
    await client`update series set channel = 'main', genre = 'Tiên hiệp'`;
    expect(await isFootballEditionExpired(saved)).toBe(false);
  });

  it("M3 khung chưa dựng xong đã expired thì không được đăng dù còn trong hạn đăng", async () => {
    const claim = await claimAt(atMorning());
    const saved = await saveFootballScript(script({ claim, title: "a" }));
    await tick(morning.buildBy);
    expect(await isFootballEditionExpired(saved)).toBe(true);
  });
});
