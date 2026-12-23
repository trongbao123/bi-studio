import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { EDITION_CLOSED_STATUSES, EDITION_LEASE_MS, EDITION_MAX_ATTEMPTS } from "@/lib/football/constants/edition.constant";
import { latestFootballStart, type FootballSlot } from "@/lib/football/edition";
import { footballPhaseAttempts, parseFootballEdition, type FootballEditionRecord } from "@/lib/football/edition-record";
import { FootballClaimRefusal } from "@/lib/football/enums/FootballClaimRefusal.enum";
import { FootballEditionStatus } from "@/lib/football/enums/FootballEditionStatus.enum";
import type { UsedStory } from "@/lib/football/stories";
import { findFootballEpisode, footballEpisodeGoneReason } from "./football-edition-episode";
import { claimFence, dbNowMs, footballEditionKey, statusList } from "./football-edition-sql";

/** Quyền ghi vào một khung; `record` là bản ghi lúc vừa giữ được. */
export interface FootballClaim {
  key: string;
  seriesId: number;
  slot: FootballSlot;
  token: string;
  record: FootballEditionRecord;
}

/** Giữ được thì có `claim`, không thì có `refusal`. */
export interface FootballClaimResult {
  claim: FootballClaim | null;
  refusal: FootballClaimRefusal | null;
}

interface ClaimRequest {
  seriesId: number;
  slot: FootballSlot;
}

async function upsertClaim({ key, slot, token }: { key: string; slot: FootballSlot; token: string }) {
  const startsAtMs = slot.startsAt.getTime();
  const latestNew = latestFootballStart({ slot, scripted: false });
  const latestScripted = latestFootballStart({ slot, scripted: true });
  const latestNewMs = latestNew.getTime();
  const latestScriptedMs = latestScripted.getTime();
  const fresh: Omit<FootballEditionRecord, "heartbeatAtMs"> = {
    status: FootballEditionStatus.CLAIMED, token, writeAttempts: 1, renderAttempts: 0, startsAtMs, expiresAtMs: slot.buildBy.getTime(),
    chapterId: null, videoId: null, usedStories: [], resultIds: [], reason: null,
  };
  const freshJson = JSON.stringify(fresh);
  const closed = statusList(EDITION_CLOSED_STATUSES);
  const unscripted = sql`app_settings.value->>'chapterId' is null`;
  const rows = await db().execute(sql`
    insert into app_settings (key, value, updated_at)
    select ${key}::text, ${freshJson}::jsonb || jsonb_build_object('heartbeatAtMs', ${dbNowMs}), now()
    where ${dbNowMs} between ${startsAtMs}::bigint and ${latestScriptedMs}::bigint
      and (${dbNowMs} <= ${latestNewMs}::bigint or exists (select 1 from app_settings where key = ${key}))
    on conflict (key) do update set updated_at = now(), value = app_settings.value || jsonb_build_object(
      'status', case when ${unscripted} then ${FootballEditionStatus.CLAIMED}::text else ${FootballEditionStatus.SCRIPTED}::text end,
      'token', ${token}::text, 'heartbeatAtMs', ${dbNowMs},
      'writeAttempts', coalesce((app_settings.value->>'writeAttempts')::int, 0) + case when ${unscripted} then 1 else 0 end,
      'renderAttempts', coalesce((app_settings.value->>'renderAttempts')::int, 0) + case when ${unscripted} then 0 else 1 end,
      'reason', null::text)
    where app_settings.value->>'status' not in (${closed})
      and (app_settings.value->>'chapterId' is not null or ${dbNowMs} <= ${latestNewMs}::bigint)
      and coalesce((app_settings.value->>(case when ${unscripted} then 'writeAttempts' else 'renderAttempts' end))::int, 0) < ${EDITION_MAX_ATTEMPTS}
      and (app_settings.value->>'status' = ${FootballEditionStatus.FAILED} or (app_settings.value->>'heartbeatAtMs')::bigint <= ${dbNowMs} - ${EDITION_LEASE_MS}::bigint)
    returning value`);

  return rows[0]?.value;
}

async function readRefusal(key: string): Promise<FootballClaimRefusal> {
  const rows = await db().execute(sql`select ${dbNowMs} as now_ms, value from app_settings where key = ${key}`);
  const [row] = rows;
  if (!row) {
    return FootballClaimRefusal.NOT_OPEN;
  }

  const record = parseFootballEdition({ key, value: row.value });
  const nowMs = Number(row.now_ms);

  return refusalOf({ record, nowMs });
}

function refusalOf({ record, nowMs }: { record: FootballEditionRecord; nowMs: number }): FootballClaimRefusal {
  if (EDITION_CLOSED_STATUSES.includes(record.status)) {
    return FootballClaimRefusal.FINISHED;
  }

  const stopped = record.status === FootballEditionStatus.FAILED || record.heartbeatAtMs <= nowMs - EDITION_LEASE_MS;
  if (!stopped) {
    return FootballClaimRefusal.BUSY;
  }

  const spent = footballPhaseAttempts(record) >= EDITION_MAX_ATTEMPTS;

  return spent ? FootballClaimRefusal.ATTEMPTS_EXHAUSTED : FootballClaimRefusal.NOT_OPEN;
}

async function closeGoneEpisode(claim: FootballClaim): Promise<boolean> {
  const { key, record } = claim;
  const { chapterId, videoId, renderAttempts } = record;
  if (chapterId === null || videoId === null) {
    return false;
  }

  const query = { key, chapterId, videoId };
  const episode = await findFootballEpisode(query);
  if (episode) {
    return false;
  }

  const reason = footballEpisodeGoneReason(query);
  const patch = { status: FootballEditionStatus.SKIPPED, reason, renderAttempts: renderAttempts - 1 };
  await writeFootballEdition({ claim, patch });

  return true;
}

/**
 * Giữ một khung bằng một câu upsert. Khung đã có kịch bản mà chương bị xoá thì đóng ngay, không tính lượt dựng.
 * @param request - bộ và khung
 * @returns quyền ghi, hoặc lý do bị từ chối
 */
export async function claimFootballEdition({ seriesId, slot }: ClaimRequest): Promise<FootballClaimResult> {
  const key = footballEditionKey({ seriesId, slot });
  const token = randomUUID();
  const claimed = await upsertClaim({ key, slot, token });
  if (!claimed) {
    const refusal = await readRefusal(key);

    return { claim: null, refusal };
  }

  const record = parseFootballEdition({ key, value: claimed });
  const claim = { key, seriesId, slot, token, record };
  const gone = await closeGoneEpisode(claim);

  return gone ? { claim: null, refusal: FootballClaimRefusal.EPISODE_GONE } : { claim, refusal: null };
}

/** Giờ hiện tại của DB. */
export async function readDatabaseNow(): Promise<Date> {
  const rows = await db().execute(sql`select ${dbNowMs} as now_ms`);
  const nowMs = Number(rows[0]?.now_ms);

  return new Date(nowMs);
}

interface EditionWrite {
  claim: FootballClaim;
  patch: Partial<FootballEditionRecord>;
  scripted?: boolean;
  connection?: ReturnType<typeof db>;
}

async function patchFootballEdition({ claim, patch, scripted, connection = db() }: EditionWrite): Promise<boolean> {
  const patchJson = JSON.stringify(patch);
  const fence = claimFence(claim);
  const required = scripted ?? null;
  const rows = await connection.execute(sql`
    update app_settings set updated_at = now(), value = value || ${patchJson}::jsonb || jsonb_build_object('heartbeatAtMs', ${dbNowMs})
    where ${fence}
      and (${required}::boolean is null or (value->>'chapterId' is not null) = ${required}::boolean)
    returning value`);

  return rows.length > 0;
}

/** Lỗi khi job không còn quyền ghi: mất token, khung đã đóng, quá hạn hoặc sai bước. */
export const lostClaimError = ({ key }: Pick<FootballClaim, "key">) => new Error(`Không còn quyền ghi khung "${key}" (token cũ, khung đã đóng, quá hạn hoặc sai bước).`);

/**
 * Ghi có kiểm token.
 * @param write - quyền ghi, thay đổi và điều kiện bước
 * @throws Error khi không còn quyền ghi
 */
export async function writeFootballEdition(write: EditionWrite): Promise<void> {
  const written = await patchFootballEdition(write);
  if (!written) {
    throw lostClaimError(write.claim);
  }
}

/** Làm mới lease; false nghĩa là job không còn được ghi vào khung. */
export const heartbeatFootballEdition = (claim: FootballClaim) => patchFootballEdition({ claim, patch: {} });

/** Gọi ngay trước mỗi bước tốn AI: ném lỗi nếu đã mất chỗ, còn chỗ thì làm mới lease. */
export const assertFootballClaim = (claim: FootballClaim) => writeFootballEdition({ claim, patch: {} });

/** Trạng thái của khung nếu token còn là của job này, ngược lại null. */
export async function readHeldStatus({ key, token }: Pick<FootballClaim, "key" | "token">): Promise<string | null> {
  const rows = await db().execute(sql`select value->>'status' as status from app_settings where key = ${key} and value->>'token' = ${token}`);
  const status = rows[0]?.status;

  return typeof status === "string" ? status : null;
}

/** Phần đã gom của một khung. */
export interface FootballCollection {
  claim: FootballClaim;
  usedStories: UsedStory[];
  resultIds: number[];
  matchKeys?: string[];
}

/** Lưu tin đã chọn, id trận FPL và khoá trận giải khác trước khi viết kịch bản. */
export function saveFootballCollection({ claim, usedStories, resultIds, matchKeys }: FootballCollection) {
  const patch = { status: FootballEditionStatus.COLLECTED, usedStories, resultIds, matchKeys };

  return writeFootballEdition({ claim, patch, scripted: false });
}

/**
 * Dựng xong, đóng khung. Gọi lại với cùng token khi khung đã done thì không lỗi.
 * @param claim - quyền ghi
 * @throws Error khi không còn quyền ghi
 */
export async function completeFootballEdition(claim: FootballClaim): Promise<void> {
  const { key, token } = claim;
  const patchJson = JSON.stringify({ status: FootballEditionStatus.DONE });
  const rows = await db().execute(sql`
    update app_settings set updated_at = now(), value = value || ${patchJson}::jsonb
    where key = ${key} and value->>'token' = ${token} and (value->>'status' = ${FootballEditionStatus.DONE}
      or (value->>'status' = ${FootballEditionStatus.SCRIPTED} and (value->>'expiresAtMs')::bigint > ${dbNowMs}))
    returning key`);
  if (rows.length === 0) {
    throw lostClaimError(claim);
  }
}

/** Lượt này hỏng: nhả khung để nhịp sau thử lại ngay nếu còn lượt. */
export function failFootballEdition({ claim, reason }: { claim: FootballClaim; reason: string }) {
  const patch = { status: FootballEditionStatus.FAILED, reason };

  return writeFootballEdition({ claim, patch });
}
