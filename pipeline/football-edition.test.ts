import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EDITION_HEARTBEAT_MS } from "@/lib/football/constants/edition.constant";
import { footballSlot } from "@/lib/football/edition";
import { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import { claimFootballEdition, completeFootballEdition, heartbeatFootballEdition, withFootballHeartbeat, type FootballClaim } from "./football-edition-store";
import { closeExhaustedEditions, expireFootballEditions, takeFootballNotices } from "./football-edition-sweep";

const database = vi.hoisted(() => ({ execute: vi.fn() }));
vi.mock("@/db", () => ({ db: () => database }));

const NOW = "floor(extract(epoch from now()) * 1000)::bigint";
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
afterEach(() => vi.useRealTimers());

describe("AC-1 nguyên câu SQL giữ khung (CI bỏ qua Postgres)", () => {
  it("giữ chỗ là một upsert có điều kiện theo đồng hồ DB", async () => {
    database.execute.mockResolvedValueOnce([{ now_ms: "1", value: null }]);
    await claimFootballEdition({ seriesId: 7, slot });
    const { sql, params } = sentQuery(1);
    expect(sql).toBe(squash(`
      insert into app_settings (key, value, updated_at)
      select $1::text, $2::jsonb || jsonb_build_object('heartbeatAtMs', ${NOW}), now()
      where ${NOW} between $3::bigint and $4::bigint
      on conflict (key) do update set updated_at = now(), value = app_settings.value || jsonb_build_object(
        'status', case when app_settings.value->>'chapterId' is null then $5::text
          when app_settings.value->>'status' = $6 then $7::text else app_settings.value->>'status' end,
        'token', $8::text, 'heartbeatAtMs', ${NOW},
        'attempts', (app_settings.value->>'attempts')::int + 1, 'reason', null::text)
      where app_settings.value->>'status' not in ($9, $10, $11)
        and (app_settings.value->>'attempts')::int < $12
        and (app_settings.value->>'status' = $13 or (app_settings.value->>'heartbeatAtMs')::bigint <= ${NOW} - $14::bigint)
      returning value`));
    const token = params[7];
    expect(params).toEqual([
      "football_edition:7:2026-12-23:sang",
      expect.any(String),
      Date.parse("2026-12-23T08:00:00+07:00"),
      Date.parse("2026-12-23T10:30:00+07:00"),
      "claimed", "failed", "scripted", token, "done", "skipped", "expired", 3, "failed", 600_000,
    ]);
    expect(JSON.parse(params[1] as string)).toMatchObject({ status: "claimed", token, attempts: 1, chapterId: null, notified: false });
  });

  it("lệnh ghi phải khớp token, chưa kết thúc và còn hạn", async () => {
    await heartbeatFootballEdition(claim);
    const { sql, params } = sentQuery(0);
    expect(sql).toBe(squash(`
      update app_settings set updated_at = now(), value = value || $1::jsonb || jsonb_build_object('heartbeatAtMs', ${NOW})
      where key = $2 and value->>'token' = $3 and value->>'status' not in ($4, $5, $6)
        and (value->>'expiresAtMs')::bigint > ${NOW}
        and ($7::boolean is null or (value->>'chapterId' is not null) = $8::boolean)
      returning value`));
    expect(params).toEqual(["{}", claim.key, "tok", "done", "skipped", "expired", null, null]);
  });

  it("ghi bị từ chối thì ném lỗi nêu khoá", async () => {
    await expect(completeFootballEdition(claim)).rejects.toThrow(claim.key);
  });

  it("quét hết hạn, đóng khung hết lượt và lấy tin báo đều là một câu UPDATE", async () => {
    await closeExhaustedEditions(7);
    await expireFootballEditions(7);
    await takeFootballNotices(7);
    expect(sentQuery(0).sql).toBe(squash(`
      update app_settings set updated_at = now(), value = value || $1::jsonb
      where starts_with(key, $2) and value->>'status' not in ($3, $4, $5, $6) and (value->>'attempts')::int >= $7
        and (value->>'heartbeatAtMs')::bigint <= ${NOW} - $8::bigint
      returning key`));
    expect(sentQuery(1).sql).toBe(squash(`
      update app_settings set updated_at = now(), value = value || $1::jsonb
      where starts_with(key, $2) and value->>'status' not in ($3, $4, $5) and (value->>'expiresAtMs')::bigint <= ${NOW}
        and not (value->>'status' = $6 and (value->>'attempts')::int >= $7 and value->>'notified' = 'false'
          and (value->>'expiresAtMs')::bigint > ${NOW} - $8::bigint)
      returning key`));
    expect(sentQuery(2).sql).toBe(squash(`
      update app_settings set updated_at = now(), value = value || $1::jsonb
      where starts_with(key, $2) and value->>'notified' = 'false'
        and (value->>'status' = $3 or (value->>'status' = $4 and (value->>'attempts')::int >= $5))
        and (value->>'expiresAtMs')::bigint > ${NOW} - $6::bigint
      returning key, value`));
    expect(sentQuery(1).params[1]).toBe("football_edition:7:");
  });
});

describe("nhịp tim", () => {
  it("đập đều khi việc đang chạy và dừng khi xong", async () => {
    vi.useFakeTimers();
    database.execute.mockResolvedValue([{ value: {} }]);
    const work = () => new Promise<string>((resolve) => setTimeout(() => resolve("ok"), EDITION_HEARTBEAT_MS * 3));
    const running = withFootballHeartbeat({ claim, work });
    await vi.advanceTimersByTimeAsync(EDITION_HEARTBEAT_MS * 3);
    await expect(running).resolves.toBe("ok");
    const beats = database.execute.mock.calls.length;
    expect(beats).toBeGreaterThanOrEqual(2);
    await vi.advanceTimersByTimeAsync(EDITION_HEARTBEAT_MS * 3);
    expect(database.execute.mock.calls.length).toBe(beats);
  });

  it("nhịp tim lỗi chỉ cảnh báo, không làm hỏng việc", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    database.execute.mockRejectedValue(new Error("ECONNRESET"));
    const work = () => new Promise<number>((resolve) => setTimeout(() => resolve(1), EDITION_HEARTBEAT_MS + 1));
    const running = withFootballHeartbeat({ claim, work });
    await vi.advanceTimersByTimeAsync(EDITION_HEARTBEAT_MS + 1);
    await expect(running).resolves.toBe(1);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
