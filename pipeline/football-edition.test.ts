import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EDITION_HEARTBEAT_MS, EDITION_LEASE_MS } from "@/lib/football/constants/edition.constant";
import { footballSlot, latestFootballStart } from "@/lib/football/edition";
import { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import { withFootballHeartbeat } from "./football-edition-heartbeat";
import { claimFootballEdition, completeFootballEdition, heartbeatFootballEdition, type FootballClaim } from "./football-edition-store";
import { expireFootballEditions, pruneFootballEditions } from "./football-edition-sweep";

const database = vi.hoisted(() => ({ execute: vi.fn() }));
vi.mock("@/db", () => ({ db: () => database }));

const NOW = "floor(extract(epoch from clock_timestamp()) * 1000)::bigint";
const UNSCRIPTED = "app_settings.value->>'chapterId' is null";
const slot = footballSlot({ date: "2026-12-23", edition: FootballEdition.MORNING });
const claim: FootballClaim = { key: "football_edition:7:2026-12-23:sang", seriesId: 7, slot, token: "tok", record: {} as FootballClaim["record"] };
const squash = (text: string) => text.replace(/\s+/g, " ").trim();

function sentQuery(index: number) {
  const query = database.execute.mock.calls[index][0] as SQL;
  const { sql, params } = new PgDialect().sqlToQuery(query);

  return { sql: squash(sql), params };
}

beforeEach(() => {
  database.execute.mockReset();
  database.execute.mockResolvedValue([]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("AC-1 nguyên câu SQL (CI bỏ qua Postgres)", () => {
  it("giữ chỗ là một upsert có điều kiện theo đồng hồ DB, không đọc trước", async () => {
    await claimFootballEdition({ seriesId: 7, slot });
    const { sql, params } = sentQuery(0);
    expect(sql).toBe(squash(`
      insert into app_settings (key, value, updated_at)
      select $1::text, $2::jsonb || jsonb_build_object('heartbeatAtMs', ${NOW}), now()
      where ${NOW} between $3::bigint and $4::bigint
        and (${NOW} <= $5::bigint or exists (select 1 from app_settings where key = $6))
      on conflict (key) do update set updated_at = now(), value = app_settings.value || jsonb_build_object(
        'status', case when ${UNSCRIPTED} then $7::text else $8::text end,
        'token', $9::text, 'heartbeatAtMs', ${NOW},
        'writeAttempts', coalesce((app_settings.value->>'writeAttempts')::int, 0) + case when ${UNSCRIPTED} then 1 else 0 end,
        'renderAttempts', coalesce((app_settings.value->>'renderAttempts')::int, 0) + case when ${UNSCRIPTED} then 0 else 1 end,
        'reason', null::text)
      where app_settings.value->>'status' not in ($10, $11, $12)
        and (app_settings.value->>'chapterId' is not null or ${NOW} <= $13::bigint)
        and coalesce((app_settings.value->>(case when ${UNSCRIPTED} then 'writeAttempts' else 'renderAttempts' end))::int, 0) < $14
        and (app_settings.value->>'status' = $15 or (app_settings.value->>'heartbeatAtMs')::bigint <= ${NOW} - $16::bigint)
      returning value`));
    const token = params[8];
    const fresh = latestFootballStart({ slot, scripted: false }).getTime();
    expect(params).toEqual([
      claim.key, expect.any(String), slot.startsAt.getTime(), latestFootballStart({ slot, scripted: true }).getTime(), fresh, claim.key,
      "claimed", "scripted", token, "done", "skipped", "expired", fresh, 3, "failed", EDITION_LEASE_MS,
    ]);
    expect(JSON.parse(params[1] as string)).toMatchObject({ status: "claimed", token, writeAttempts: 1, renderAttempts: 0, chapterId: null });
  });

  it("lệnh ghi phải khớp token, chưa đóng và còn hạn dựng", async () => {
    await heartbeatFootballEdition(claim);
    const { sql, params } = sentQuery(0);
    expect(sql).toBe(squash(`
      update app_settings set updated_at = now(), value = value || $1::jsonb || jsonb_build_object('heartbeatAtMs', ${NOW})
      where key = $2 and value->>'token' = $3 and value->>'status' not in ($4, $5, $6, $7)
        and (value->>'expiresAtMs')::bigint > ${NOW}
        and ($8::boolean is null or (value->>'chapterId' is not null) = $9::boolean)
      returning value`));
    expect(params).toEqual(["{}", claim.key, "tok", "done", "skipped", "expired", "failed", null, null]);
  });

  it("ghi bị từ chối thì ném lỗi nêu khoá", async () => {
    await expect(completeFootballEdition(claim)).rejects.toThrow(claim.key);
  });

  it("quét hết hạn và dọn khoá cũ chỉ đụng khoá của đúng bộ, không returning", async () => {
    await expireFootballEditions(7);
    await pruneFootballEditions({ seriesId: 7, nowMs: slot.startsAt.getTime() });
    expect(sentQuery(0).sql).toBe(squash(`
      update app_settings set updated_at = now(), value = value || $1::jsonb
      where starts_with(key, $2) and value->>'status' not in ($3, $4, $5)
        and case when jsonb_typeof(value->'expiresAtMs') = 'number' then (value->>'expiresAtMs')::numeric <= ${NOW} else false end`));
    expect(sentQuery(1).sql).toBe('delete from app_settings where starts_with(key, $1) and key collate "C" < $2');
    expect(sentQuery(1).params).toEqual(["football_edition:7:", "football_edition:7:2026-11-23"]);
  });
});

function answer({ beat, status }: { beat: () => unknown[]; status?: string }) {
  const held = status ? [{ status }] : [];
  database.execute.mockImplementation(async (query: SQL) => {
    const { sql } = new PgDialect().sqlToQuery(query);
    const reading = sql.trim().startsWith("select");

    return reading ? held : beat();
  });
}

const sleepFor = (ms: number) => () => new Promise<string>((resolve) => setTimeout(() => resolve("ok"), ms));

describe("M2 nhịp tim", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  async function run({ ms }: { ms: number }) {
    let seen = new AbortController().signal;
    const work = (signal: AbortSignal) => {
      seen = signal;

      return sleepFor(ms)();
    };
    const outcome = withFootballHeartbeat({ claim, work }).then((value) => ({ value }), (error: Error) => ({ error: error.message }));

    return { outcome, signal: () => seen };
  }

  it("đập đều khi việc đang chạy và dừng khi xong", async () => {
    answer({ beat: () => [{ value: {} }] });
    const { outcome, signal } = await run({ ms: EDITION_HEARTBEAT_MS * 3 });
    await vi.advanceTimersByTimeAsync(EDITION_HEARTBEAT_MS * 3);
    await expect(outcome).resolves.toEqual({ value: "ok" });
    expect(signal().aborted).toBe(false);
    const beats = database.execute.mock.calls.length;
    expect(beats).toBeGreaterThanOrEqual(3);
    await vi.advanceTimersByTimeAsync(EDITION_HEARTBEAT_MS * 3);
    expect(database.execute.mock.calls.length).toBe(beats);
  });

  it("nhịp bị từ chối thì abort ngay và kết thúc bằng lỗi mất chỗ", async () => {
    let held = true;
    answer({ beat: () => (held ? [{ value: {} }] : []) });
    const { outcome, signal } = await run({ ms: EDITION_HEARTBEAT_MS * 3 });
    await vi.advanceTimersByTimeAsync(1);
    held = false;
    await vi.advanceTimersByTimeAsync(EDITION_HEARTBEAT_MS);
    expect(signal().aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(EDITION_HEARTBEAT_MS * 2);
    await expect(outcome).resolves.toEqual({ error: expect.stringContaining(claim.key) });
  });

  it("chưa có chỗ ngay từ đầu thì không chạy việc", async () => {
    answer({ beat: () => [] });
    const work = vi.fn(async () => "ok");
    await expect(withFootballHeartbeat({ claim, work })).rejects.toThrow(claim.key);
    expect(work).not.toHaveBeenCalled();
  });

  it("lỗi mạng ít hơn lease thì chỉ cảnh báo; quá lease không có nhịp thành công thì abort", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    let broken = false;
    answer({ beat: () => {
      if (broken) throw new Error("ECONNRESET");

      return [{ value: {} }];
    } });
    const { outcome, signal } = await run({ ms: EDITION_LEASE_MS + EDITION_HEARTBEAT_MS });
    await vi.advanceTimersByTimeAsync(1);
    broken = true;
    await vi.advanceTimersByTimeAsync(EDITION_LEASE_MS - EDITION_HEARTBEAT_MS);
    expect(signal().aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(EDITION_HEARTBEAT_MS);
    expect(signal().aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(EDITION_HEARTBEAT_MS);
    await expect(outcome).resolves.toEqual({ error: expect.stringContaining(claim.key) });
    expect(warn).toHaveBeenCalled();
  });

  it("đồng hồ nhảy quá lease nhưng nhịp thử vẫn được nhận thì không abort", async () => {
    answer({ beat: () => [{ value: {} }] });
    const { outcome, signal } = await run({ ms: EDITION_HEARTBEAT_MS * 2 });
    await vi.advanceTimersByTimeAsync(1);
    vi.setSystemTime(Date.now() + EDITION_LEASE_MS * 2);
    await vi.advanceTimersByTimeAsync(EDITION_HEARTBEAT_MS * 2);
    await expect(outcome).resolves.toEqual({ value: "ok" });
    expect(signal().aborted).toBe(false);
  });

  it("truy vấn nhịp tim bị treo quá lease thì abort và không chờ nó mãi", async () => {
    let hung = false;
    answer({ beat: () => (hung ? (new Promise<never>(() => undefined) as unknown as unknown[]) : [{ value: {} }]) });
    const { outcome, signal } = await run({ ms: EDITION_LEASE_MS + EDITION_HEARTBEAT_MS });
    await vi.advanceTimersByTimeAsync(1);
    hung = true;
    await vi.advanceTimersByTimeAsync(EDITION_LEASE_MS + EDITION_HEARTBEAT_MS);
    expect(signal().aborted).toBe(true);
    await expect(outcome).resolves.toEqual({ error: expect.stringContaining(claim.key) });
  });

  it("việc tự đóng khung (done) thì nhịp bị từ chối không tính là mất chỗ", async () => {
    let done = false;
    answer({ beat: () => (done ? [] : [{ value: {} }]), status: "done" });
    const { outcome, signal } = await run({ ms: EDITION_HEARTBEAT_MS * 2 });
    await vi.advanceTimersByTimeAsync(1);
    done = true;
    await vi.advanceTimersByTimeAsync(EDITION_HEARTBEAT_MS * 2);
    await expect(outcome).resolves.toEqual({ value: "ok" });
    expect(signal().aborted).toBe(false);
  });
});
