import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { EDITION_CLOSED_STATUSES, EDITION_HEARTBEAT_MS, EDITION_KEY_PREFIX, EDITION_LEASE_MS, EDITION_MAX_ATTEMPTS } from "@/lib/football/constants/edition.constant";
import { latestFootballStart, type FootballSlot } from "@/lib/football/edition";
import { parseFootballEdition, type FootballEditionEntry, type FootballEditionRecord } from "@/lib/football/edition-record";
import { FootballClaimRefusal } from "@/lib/football/enums/FootballClaimRefusal.enum";
import type { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import { FootballEditionStatus } from "@/lib/football/enums/FootballEditionStatus.enum";
import type { UsedStory } from "@/lib/football/stories";
import { claimFence, closedStatuses, dbNowMs, seriesPrefix } from "./football-edition-sql";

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

const footballEditionKey = ({ seriesId, slot }: ClaimRequest) => `${EDITION_KEY_PREFIX}${seriesId}:${slot.date}:${slot.edition}`;

async function readFootballEdition(key: string) {
  const rows = await db().execute(sql`select ${dbNowMs} as now_ms, (select value from app_settings where key = ${key}) as value`);
  const stored = rows[0]?.value ?? null;
  const record = stored === null ? null : parseFootballEdition({ key, value: stored });
  const nowMs = Number(rows[0]?.now_ms);

  return { record, nowMs };
}

/** Giờ hiện tại của DB. */
export async function readDatabaseNow(): Promise<Date> {
  const rows = await db().execute(sql`select ${dbNowMs} as now_ms`);
  const nowMs = Number(rows[0]?.now_ms);

  return new Date(nowMs);
}

async function upsertClaim({ key, slot, token }: { key: string; slot: FootballSlot; token: string }) {
  const startsAtMs = slot.startsAt.getTime();
  const latestStart = latestFootballStart(slot);
  const latestStartMs = latestStart.getTime();
  const fresh: Omit<FootballEditionRecord, "heartbeatAtMs"> = {
    status: FootballEditionStatus.CLAIMED, token, attempts: 1, startsAtMs, expiresAtMs: slot.expiresAt.getTime(),
    chapterId: null, videoId: null, usedStories: [], resultIds: [], reason: null, notified: false,
  };
  const freshJson = JSON.stringify(fresh);
  const closed = closedStatuses();
  const rows = await db().execute(sql`
    insert into app_settings (key, value, updated_at)
    select ${key}::text, ${freshJson}::jsonb || jsonb_build_object('heartbeatAtMs', ${dbNowMs}), now()
    where ${dbNowMs} between ${startsAtMs}::bigint and ${latestStartMs}::bigint
    on conflict (key) do update set updated_at = now(), value = app_settings.value || jsonb_build_object(
      'status', case when app_settings.value->>'chapterId' is null then ${FootballEditionStatus.CLAIMED}::text
        when app_settings.value->>'status' = ${FootballEditionStatus.FAILED} then ${FootballEditionStatus.SCRIPTED}::text else app_settings.value->>'status' end,
      'token', ${token}::text, 'heartbeatAtMs', ${dbNowMs},
      'attempts', (app_settings.value->>'attempts')::int + 1, 'reason', null::text)
    where app_settings.value->>'status' not in (${closed})
      and (app_settings.value->>'attempts')::int < ${EDITION_MAX_ATTEMPTS}
      and (app_settings.value->>'status' = ${FootballEditionStatus.FAILED} or (app_settings.value->>'heartbeatAtMs')::bigint <= ${dbNowMs} - ${EDITION_LEASE_MS}::bigint)
    returning value`);

  return rows[0]?.value;
}

interface Refused {
  record: FootballEditionRecord | null;
  nowMs: number;
  slot: FootballSlot;
}

function isExhausted({ record, nowMs }: { record: FootballEditionRecord; nowMs: number }): boolean {
  const stopped = record.status === FootballEditionStatus.FAILED || record.heartbeatAtMs <= nowMs - EDITION_LEASE_MS;
  const spent = record.attempts >= EDITION_MAX_ATTEMPTS;

  return spent && stopped;
}

function heldOrClosed({ nowMs, slot }: Refused): FootballClaimRefusal {
  const latestStart = latestFootballStart(slot);
  const open = nowMs >= slot.startsAt.getTime() && nowMs <= latestStart.getTime();

  return open ? FootballClaimRefusal.BUSY : FootballClaimRefusal.NOT_OPEN;
}

function refusalOf(refused: Refused): FootballClaimRefusal {
  const { record, nowMs } = refused;
  if (!record) {
    return FootballClaimRefusal.NOT_OPEN;
  }

  if (EDITION_CLOSED_STATUSES.includes(record.status)) {
    return FootballClaimRefusal.FINISHED;
  }

  return isExhausted({ record, nowMs }) ? FootballClaimRefusal.ATTEMPTS_EXHAUSTED : heldOrClosed(refused);
}

/**
 * Giữ một khung. Bản ghi hỏng được đọc ra lỗi trước khi ghi gì.
 * @param request - bộ và khung
 * @returns quyền ghi, hoặc lý do bị từ chối
 */
export async function claimFootballEdition({ seriesId, slot }: ClaimRequest): Promise<FootballClaimResult> {
  const key = footballEditionKey({ seriesId, slot });
  await readFootballEdition(key);
  const token = randomUUID();
  const claimed = await upsertClaim({ key, slot, token });
  if (claimed) {
    const record = parseFootballEdition({ key, value: claimed });
    const claim = { key, seriesId, slot, token, record };

    return { claim, refusal: null };
  }

  const current = await readFootballEdition(key);
  const refusal = refusalOf({ ...current, slot });

  return { claim: null, refusal };
}

/** Mọi khung đã lưu của một bộ; một bản ghi hỏng làm cả lượt dừng. */
export async function listFootballEditions(seriesId: number): Promise<FootballEditionEntry[]> {
  const prefix = seriesPrefix(seriesId);
  const rows = await db().execute(sql`select key, value from app_settings where starts_with(key, ${prefix}) order by key`);
  const entries: FootballEditionEntry[] = [];
  for (const row of rows) {
    const key = String(row.key);
    const [date, edition] = key.slice(prefix.length).split(":");
    const record = parseFootballEdition({ key, value: row.value });
    entries.push({ date, edition: edition as FootballEdition, record });
  }

  return entries;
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

/** Làm mới lease; false nghĩa là job này không còn giữ khung. */
export const heartbeatFootballEdition = (claim: FootballClaim) => patchFootballEdition({ claim, patch: {} });

/** Lưu tin đã chọn và id trận trước khi viết kịch bản. */
export function saveFootballCollection({ claim, usedStories, resultIds }: { claim: FootballClaim; usedStories: UsedStory[]; resultIds: number[] }) {
  const patch = { status: FootballEditionStatus.COLLECTED, usedStories, resultIds };

  return writeFootballEdition({ claim, patch, scripted: false });
}

/** Video đã giao cho bước dựng; bước đó vẫn phải giữ nhịp tim. */
export function markFootballQueued(claim: FootballClaim) {
  const patch = { status: FootballEditionStatus.QUEUED };

  return writeFootballEdition({ claim, patch, scripted: true });
}

/** Dựng xong, đóng khung. */
export function completeFootballEdition(claim: FootballClaim) {
  const patch = { status: FootballEditionStatus.DONE, token: null };

  return writeFootballEdition({ claim, patch, scripted: true });
}

/** Lượt này hỏng: nhả khung để nhịp sau thử lại ngay nếu còn lượt. */
export function failFootballEdition({ claim, reason }: { claim: FootballClaim; reason: string }) {
  const patch = { status: FootballEditionStatus.FAILED, token: null, reason };

  return writeFootballEdition({ claim, patch });
}

async function beatFootballEdition(claim: FootballClaim): Promise<void> {
  const { key } = claim;
  try {
    const held = await heartbeatFootballEdition(claim);
    if (!held) {
      console.warn(`⚠ Nhịp tim bị từ chối, job không còn giữ khung ${key}`);
    }
  } catch (error) {
    console.warn(`⚠ Không gửi được nhịp tim cho khung ${key}`, error);
  }
}

/**
 * Chạy một việc dài trong khi giữ lease bằng nhịp tim. Việc không được chặn event loop, nếu không nhịp tim ngừng.
 * @param job - quyền ghi và việc cần chạy
 * @returns kết quả của việc
 */
export async function withFootballHeartbeat<T>({ claim, work }: { claim: FootballClaim; work: () => Promise<T> }): Promise<T> {
  const timer = setInterval(() => void beatFootballEdition(claim), EDITION_HEARTBEAT_MS);
  try {
    return await work();
  } finally {
    clearInterval(timer);
  }
}
