import { readFile } from "node:fs/promises";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { FootballClaimRefusal } from "@/lib/football/enums/FootballClaimRefusal.enum";
import { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import { FootballSlotReason } from "@/lib/football/enums/FootballSlotReason.enum";
import { footballNewsWindow } from "@/lib/football/stories";
import { beginFootballEdition, isFootballEditionExpired, readFootballHistory, skipFootballEdition } from "./football-edition";
import { saveFootballScript } from "./football-edition-script";
import {
  completeFootballEdition, failFootballEdition, heartbeatFootballEdition, markFootballQueued, saveFootballCollection, type FootballClaim,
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
  create function testclock.now() returns timestamptz language sql stable as
    'select coalesce((select at from testclock.clock limit 1), pg_catalog.now())';
`;

let client: ReturnType<typeof postgres>;
let database: ReturnType<typeof drizzle<typeof schema>>;
let seriesId: number;
const notify = vi.fn<(text: string) => Promise<boolean>>(async () => true);

const setClock = async (vnTime: string) => {
  const instant = `${vnTime}+07:00`;
  await client`delete from testclock.clock`;
  await client`insert into testclock.clock values (${instant}::timestamptz)`;
};
const begin = () => beginFootballEdition({ seriesId, notify });
const claimAt = async (vnTime: string) => {
  await setClock(vnTime);
  const { claim } = await begin();
  expect(claim).not.toBeNull();

  return claim as FootballClaim;
};
const script = ({ claim, title }: { claim: FootballClaim; title: string }) => {
  const dossier = { topic: title, sources: [], fetchedAt: "2026-12-23T01:00:00.000Z" };

  return { claim, title, outline: "o", content: "nội dung", dossier };
};
const record = async (key: string) => (await client`select value from app_settings where key = ${key}`)[0]?.value;
const insertRecord = async ({ key, stored }: { key: string; stored: object }) => {
  const json = JSON.stringify(stored);
  await client`insert into app_settings (key, value) values (${key}, ${json}::jsonb)`;
};
const story = (url: string) => ({ titles: [url], urls: [url], official: false, publishedAt: "2026-12-22T10:00:00.000Z" });
const counts = async () => {
  const [row] = await client`select (select count(*)::int from chapters) as chapters, (select count(*)::int from videos) as videos`;

  return [row.chapters, row.videos];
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

describe.skipIf(!TEST_DATABASE_URL)("FOOTBALL-CHANNEL lát 3: giữ khung trên Postgres thật", () => {
  beforeAll(async () => {
    const address = new URL(ADMIN_URL);
    if (!["localhost", "127.0.0.1"].includes(address.hostname)) throw new Error("Chỉ chạy trên Postgres localhost.");
    const admin = postgres(ADMIN_URL, { max: 1, prepare: false });
    await admin.unsafe(`create database ${TEST_DATABASE}`);
    await admin.end();
    address.pathname = `/${TEST_DATABASE}`;
    await migrateSchema(address.href);
    client = postgres(address.href, { max: 12, prepare: false, connection: { search_path: "testclock,public,pg_catalog" } });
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
    await client`delete from app_settings`;
    await client`delete from series`;
    const [owner] = await database.insert(schema.series).values({ title: "BĐ", genre: "Bóng đá", channel: "bong-da", premise: "p", bible: "b" }).returning();
    seriesId = owner.id;
    notify.mockReset();
    notify.mockResolvedValue(true);
  });

  const morningKey = () => `football_edition:${seriesId}:2026-12-23:sang`;
  const eveningKey = () => `football_edition:${seriesId}:2026-12-23:toi`;

  it("AC-1 tám job cùng claim, đúng một thắng", async () => {
    await setClock("2026-12-23T08:00:00");
    const results = await Promise.all(Array.from({ length: 8 }, begin));
    expect(results.filter((result) => result.claim)).toHaveLength(1);
    expect(results.filter((result) => result.refusal === FootballClaimRefusal.BUSY)).toHaveLength(7);
    expect(await record(morningKey())).toMatchObject({ status: "claimed", attempts: 1, chapterId: null });
  });

  it("AC-6 ranh giới theo đồng hồ DB: 07:59:59, 11:50 và 12:00 không tạo khung", async () => {
    const cases = [["07:59:59", FootballSlotReason.BEFORE_SLOT], ["11:50:00", FootballSlotReason.TOO_LATE], ["12:00:00", FootballSlotReason.SLOT_EXPIRED]];
    for (const [time, reason] of cases) {
      await setClock(`2026-12-23T${time}`);
      expect(await begin()).toEqual({ claim: null, refusal: null, slotReason: reason });
    }
    expect(await client`select key from app_settings`).toHaveLength(0);
  });

  it("AC-6 job tối chạy 00:30: không tạo khung mới, khung hôm trước là expired", async () => {
    const claim = await claimAt("2026-12-23T20:00:00");
    await setClock("2026-12-24T00:30:00");
    expect((await begin()).claim).toBeNull();
    expect(await client`select key from app_settings`).toHaveLength(1);
    expect(await record(claim.key)).toMatchObject({ status: "expired", token: null });
    await expect(saveFootballScript(script({ claim, title: "trễ" }))).rejects.toThrow(claim.key);
    expect(await counts()).toEqual([0, 0]);
  });

  it("AC-6 bản sáng hết hạn không chặn bản tối; job cũ quá hạn không ghi được dù chưa quét", async () => {
    const morning = await claimAt("2026-12-23T08:00:00");
    await setClock("2026-12-23T12:00:00");
    expect(await heartbeatFootballEdition(morning)).toBe(false);
    await expect(saveFootballScript(script({ claim: morning, title: "trễ" }))).rejects.toThrow(morning.key);
    const evening = await claimAt("2026-12-23T20:00:00");
    expect(evening.key).toBe(eveningKey());
    expect(await record(morningKey())).toMatchObject({ status: "expired" });
  });

  it("AC-1 job chết sau kịch bản: trong lease thì bận, hết lease nhịp sau dùng lại kịch bản", async () => {
    const first = await claimAt("2026-12-23T08:00:00");
    const saved = await saveFootballScript(script({ claim: first, title: "bản sáng" }));
    expect(await counts()).toEqual([1, 1]);
    await setClock("2026-12-23T08:09:59");
    expect((await begin()).refusal).toBe(FootballClaimRefusal.BUSY);
    const second = await claimAt("2026-12-23T08:10:00");
    expect(second.record).toMatchObject({ status: "scripted", attempts: 2, chapterId: saved.chapterId, videoId: saved.videoId });
    expect(await saveFootballScript(script({ claim: second, title: "khác" }))).toEqual(saved);
    expect(await counts()).toEqual([1, 1]);
    const [chapter] = await database.select().from(schema.chapters);
    const [video] = await database.select().from(schema.videos);
    expect(chapter).toMatchObject({ id: saved.chapterId, number: 1, title: "bản sáng", status: "approved" });
    expect(chapter.dossier).toMatchObject({ topic: "bản sáng" });
    expect(video).toMatchObject({ id: saved.videoId, chapterId: saved.chapterId, status: "queued" });
  });

  it("job hỏng sau kịch bản: nhịp sau giữ lại ngay ở trạng thái scripted", async () => {
    const first = await claimAt("2026-12-23T08:00:00");
    await saveFootballScript(script({ claim: first, title: "a" }));
    await failFootballEdition({ claim: first, reason: "dựng hỏng" });
    const second = await claimAt("2026-12-23T08:01:00");
    expect(second.record).toMatchObject({ status: "scripted", attempts: 2, reason: null });
    expect(await counts()).toEqual([1, 1]);
  });

  it("nhịp tim giữ lease: job còn sống không bị lấy mất", async () => {
    const claim = await claimAt("2026-12-23T08:00:00");
    await setClock("2026-12-23T08:08:00");
    expect(await heartbeatFootballEdition(claim)).toBe(true);
    await setClock("2026-12-23T08:15:00");
    expect((await begin()).refusal).toBe(FootballClaimRefusal.BUSY);
  });

  it("token cũ ghi bị từ chối sau khi job khác lấy lại", async () => {
    const stale = await claimAt("2026-12-23T08:00:00");
    const fresh = await claimAt("2026-12-23T08:20:00");
    expect(await heartbeatFootballEdition(stale)).toBe(false);
    await expect(saveFootballCollection({ claim: stale, usedStories: [], resultIds: [1] })).rejects.toThrow(stale.key);
    await expect(saveFootballScript(script({ claim: stale, title: "cũ" }))).rejects.toThrow(stale.key);
    await expect(failFootballEdition({ claim: stale, reason: "lỗi cũ" })).rejects.toThrow(stale.key);
    await expect(skipFootballEdition({ claim: stale, reason: "cũ", notify })).rejects.toThrow(stale.key);
    await saveFootballScript(script({ claim: fresh, title: "mới" }));
    await expect(markFootballQueued(stale)).rejects.toThrow(stale.key);
    await expect(completeFootballEdition(stale)).rejects.toThrow(stale.key);
    expect(await counts()).toEqual([1, 1]);
    expect(notify).not.toHaveBeenCalled();
  });

  it("trạng thái đi claimed, collected, scripted, queued, done; xong rồi thì không giữ lại", async () => {
    const claim = await claimAt("2026-12-23T08:00:00");
    await expect(markFootballQueued(claim)).rejects.toThrow(claim.key);
    await saveFootballCollection({ claim, usedStories: [story("a")], resultIds: [5] });
    expect(await record(claim.key)).toMatchObject({ status: "collected", usedStories: [story("a")], resultIds: [5] });
    await saveFootballScript(script({ claim, title: "s" }));
    await expect(saveFootballCollection({ claim, usedStories: [], resultIds: [] })).rejects.toThrow(claim.key);
    await markFootballQueued(claim);
    await completeFootballEdition(claim);
    expect(await record(claim.key)).toMatchObject({ status: "done", token: null, usedStories: [story("a")] });
    await setClock("2026-12-23T09:00:00");
    expect((await begin()).refusal).toBe(FootballClaimRefusal.FINISHED);
  });

  it("lần thử thứ 4 bị chặn và báo đúng một lần", async () => {
    for (const minute of ["00", "01", "02"]) {
      const claim = await claimAt(`2026-12-23T08:${minute}:00`);
      await failFootballEdition({ claim, reason: "nguồn hỏng <x>" });
    }
    for (const minute of ["03", "04", "05"]) {
      await setClock(`2026-12-23T08:${minute}:00`);
      expect((await begin()).refusal).toBe(FootballClaimRefusal.ATTEMPTS_EXHAUSTED);
    }
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0][0]).toContain("nguồn hỏng &lt;x&gt;");
    expect(await record(morningKey())).toMatchObject({ status: "failed", attempts: 3, notified: true });
  });

  it("ba job chết im: lease lần ba còn sống thì bận, hết lease thì đóng và báo một lần", async () => {
    for (const time of ["08:00", "08:10", "08:20"]) await claimAt(`2026-12-23T${time}:00`);
    await setClock("2026-12-23T08:29:00");
    expect((await begin()).refusal).toBe(FootballClaimRefusal.BUSY);
    expect(notify).not.toHaveBeenCalled();
    await setClock("2026-12-23T08:30:00");
    await Promise.all([begin(), begin(), begin()]);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(await record(morningKey())).toMatchObject({ status: "failed", attempts: 3 });
  });

  it("lần thứ ba hỏng sát hạn vẫn được báo ở nhịp sau hạn", async () => {
    for (const time of ["08:00", "08:10"]) await claimAt(`2026-12-23T${time}:00`);
    const claim = await claimAt("2026-12-23T10:29:00");
    await failFootballEdition({ claim, reason: "hỏng" });
    await setClock("2026-12-23T12:30:00");
    await begin();
    await begin();
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("AC-6 tin hết lượt gửi hỏng mãi thì qua hạn gửi lại khung vẫn thành expired", async () => {
    notify.mockResolvedValue(false);
    for (const time of ["08:00", "08:10"]) await claimAt(`2026-12-23T${time}:00`);
    const claim = await claimAt("2026-12-23T08:20:00");
    await failFootballEdition({ claim, reason: "hỏng" });
    await setClock("2026-12-23T12:30:00");
    await begin();
    expect(await record(claim.key)).toMatchObject({ status: "failed", notified: false });
    await setClock("2026-12-24T12:00:01");
    await begin();
    expect(await record(claim.key)).toMatchObject({ status: "expired" });
  });

  it("AC-5 thiếu tin: skipped, báo đúng một lần qua nhiều nhịp", async () => {
    const claim = await claimAt("2026-12-23T08:00:00");
    await skipFootballEdition({ claim, reason: "chỉ có 3 tin", notify });
    for (const time of ["08:05", "08:30", "09:00"]) {
      await setClock(`2026-12-23T${time}:00`);
      expect((await begin()).refusal).toBe(FootballClaimRefusal.FINISHED);
    }
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0][0]).toContain("chỉ có 3 tin");
    expect(await record(claim.key)).toMatchObject({ status: "skipped", token: null, notified: true });
  });

  it("AC-5 gửi hỏng thì nhịp sau gửi lại, gửi được rồi thì thôi", async () => {
    notify.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error("mạng"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const claim = await claimAt("2026-12-23T08:00:00");
    await skipFootballEdition({ claim, reason: "thiếu tin", notify });
    for (const time of ["08:05", "08:10", "08:15"]) {
      await setClock(`2026-12-23T${time}:00`);
      await begin();
    }
    expect(notify).toHaveBeenCalledTimes(3);
    expect(await record(claim.key)).toMatchObject({ notified: true });
    warn.mockRestore();
  });

  it("hai khung lưu kịch bản cùng lúc không trùng số chương", async () => {
    const morning = await claimAt("2026-12-23T08:00:00");
    const key = eveningKey();
    const stored = await record(morning.key);
    await insertRecord({ key, stored: { ...stored, token: "khac" } });
    const evening = { ...morning, key, token: "khac" };
    await Promise.all([saveFootballScript(script({ claim: morning, title: "a" })), saveFootballScript(script({ claim: evening, title: "b" }))]);
    const numbers = await client`select number from chapters order by number`;
    expect(numbers.map((chapter) => chapter.number)).toEqual([1, 2]);
    expect(await counts()).toEqual([2, 2]);
  });

  it("một khung gọi lưu hai lần cùng lúc chỉ ra một chương và một video", async () => {
    const claim = await claimAt("2026-12-23T08:00:00");
    const request = script({ claim, title: "a" });
    const [left, right] = await Promise.all([saveFootballScript(request), saveFootballScript(request)]);
    expect(left).toEqual(right);
    expect(await counts()).toEqual([1, 1]);
  });

  it("cập nhật khung hỏng thì chương và video cùng rollback", async () => {
    const claim = await claimAt("2026-12-23T08:00:00");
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

  it("bộ không phải bóng đá thì không tạo chương", async () => {
    const claim = await claimAt("2026-12-23T08:00:00");
    await client`update series set channel = 'main', genre = 'Tiên hiệp'`;
    await expect(saveFootballScript(script({ claim, title: "a" }))).rejects.toThrow("bóng đá");
    expect(await counts()).toEqual([0, 0]);
  });

  it("AC-2 bản sáng bị bỏ thì cửa sổ bản tối nối từ bản tối hôm trước", async () => {
    const yesterday = await claimAt("2026-12-22T20:00:00");
    await saveFootballCollection({ claim: yesterday, usedStories: [story("a")], resultIds: [1] });
    await saveFootballScript(script({ claim: yesterday, title: "hôm trước" }));
    await completeFootballEdition(yesterday);
    const morning = await claimAt("2026-12-23T08:00:00");
    await saveFootballCollection({ claim: morning, usedStories: [story("b")], resultIds: [2] });
    await skipFootballEdition({ claim: morning, reason: "thiếu tin", notify });
    const evening = await claimAt("2026-12-23T20:00:00");
    const history = await readFootballHistory(evening);
    expect(history).toEqual({ used: [story("a")], reportedResults: [1], lastEditionAt: new Date("2026-12-22T20:00:00+07:00") });
    const window = footballNewsWindow({ date: evening.slot.date, edition: FootballEdition.EVENING, lastEditionAt: history.lastEditionAt });
    expect(window.start).toEqual(new Date("2026-12-22T20:00:00+07:00"));
  });

  it("AC-6 isFootballEditionExpired theo hạn khung, kể cả đã done; thiếu bản ghi thì chặn", async () => {
    const claim = await claimAt("2026-12-23T08:00:00");
    const saved = await saveFootballScript(script({ claim, title: "a" }));
    await completeFootballEdition(claim);
    await setClock("2026-12-23T11:59:59");
    expect(await isFootballEditionExpired(saved)).toBe(false);
    await setClock("2026-12-23T12:00:00");
    expect(await isFootballEditionExpired(saved)).toBe(true);
    await setClock("2026-12-23T09:00:00");
    await client`delete from app_settings`;
    expect(await isFootballEditionExpired(saved)).toBe(true);
    await client`update series set channel = 'main', genre = 'Tiên hiệp'`;
    expect(await isFootballEditionExpired(saved)).toBe(false);
  });

  it("giá trị hỏng báo lỗi rõ, không coi như khung trống và không bị ghi đè", async () => {
    await setClock("2026-12-23T08:00:00");
    await insertRecord({ key: morningKey(), stored: { status: "claimed", attempts: "x" } });
    await expect(begin()).rejects.toThrow(morningKey());
    expect(await record(morningKey())).toEqual({ status: "claimed", attempts: "x" });
  });
});
