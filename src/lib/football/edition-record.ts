import { z } from "zod";
import { EDITION_HISTORY_LOOKBACK_MS, EDITION_MAX_ATTEMPTS } from "./constants/edition.constant";
import { footballSlot, type FootballSlot } from "./edition";
import { FootballEdition } from "./enums/FootballEdition.enum";
import { FootballEditionStatus } from "./enums/FootballEditionStatus.enum";
import type { UsedStory } from "./stories";

const usedStorySchema = z.object({
  id: z.string().optional(),
  titles: z.array(z.string()),
  urls: z.array(z.string()),
  official: z.boolean().default(false),
  publishedAt: z.string(),
});
const rowId = z.int().positive().nullable();
const attempts = z.int().nonnegative().default(0);

const NEEDS_SCRIPT: readonly FootballEditionStatus[] = [FootballEditionStatus.SCRIPTED, FootballEditionStatus.DONE];

const recordSchema = z
  .object({
    status: z.enum(FootballEditionStatus),
    token: z.string().nullable(),
    heartbeatAtMs: z.int(),
    writeAttempts: attempts,
    renderAttempts: attempts,
    startsAtMs: z.int(),
    expiresAtMs: z.int(),
    chapterId: rowId,
    videoId: rowId,
    usedStories: z.array(usedStorySchema),
    resultIds: z.array(z.int()),
    matchKeys: z.array(z.string()).optional(),
    reason: z.string().nullable(),
  })
  .refine((record) => (record.chapterId === null) === (record.videoId === null), { error: "chapterId và videoId phải đi cùng nhau" })
  .refine((record) => record.chapterId !== null || !NEEDS_SCRIPT.includes(record.status), { error: "trạng thái này phải có chương" });

/** Giá trị app_settings của một khung; `expiresAtMs` là hạn dựng. Trường thêm về sau phải có `default` để bản ghi cũ vẫn đọc được. */
export type FootballEditionRecord = z.infer<typeof recordSchema>;

/** Một khung đã lưu kèm ngày và loại đọc từ khoá. */
export interface FootballEditionEntry {
  key: string;
  date: string;
  edition: FootballEdition;
  record: FootballEditionRecord;
}

/**
 * Đọc giá trị một khung; hỏng thì báo lỗi, không bao giờ coi là khung trống.
 * @param stored - khoá và giá trị app_settings
 * @returns bản ghi đã kiểm
 * @throws Error nêu khoá và chỗ sai
 */
export function parseFootballEdition({ key, value }: { key: string; value: unknown }): FootballEditionRecord {
  const parsed = recordSchema.safeParse(value);
  if (!parsed.success) {
    const detail = z.prettifyError(parsed.error);
    throw new Error(`Bản ghi khung hỏng ở app_settings "${key}": ${detail}`);
  }

  return parsed.data;
}

/** Số lượt đã dùng của bước đang cần: chưa có kịch bản là viết, có rồi là dựng. */
export function footballPhaseAttempts({ chapterId, writeAttempts, renderAttempts }: FootballEditionRecord): number {
  return chapterId === null ? writeAttempts : renderAttempts;
}

/** Khung đã đóng ở trạng thái hỏng vì hết lượt. */
export function isFootballEditionExhausted(record: FootballEditionRecord): boolean {
  const failed = record.status === FootballEditionStatus.FAILED;

  return failed && footballPhaseAttempts(record) >= EDITION_MAX_ATTEMPTS;
}

/** Phần lịch sử truyền thẳng vào `collectFootballNews`. */
export interface FootballHistory {
  used: UsedStory[];
  reportedResults?: number[];
  /** Khoá trận giải ngoài Ngoại hạng Anh đã nêu. */
  reportedMatches?: string[];
  lastEditionAt?: Date;
}

/** Trạng thái thật của video; thiếu trong bảng nghĩa là video đã bị xoá. */
export interface FootballVideoState {
  published: boolean;
  /** Chủ kênh đã bỏ bản này: tin của nó được dùng lại. */
  dropped?: boolean;
}

interface HistoryQuery {
  entries: FootballEditionEntry[];
  slot: FootballSlot;
  nowMs: number;
  videos: ReadonlyMap<number, FootballVideoState>;
}

const isComedy = (edition: FootballEdition) => edition === FootballEdition.COMEDY;

function stillPublishable({ entry, nowMs }: { entry: FootballEditionEntry; nowMs: number }): boolean {
  const { record, date, edition } = entry;
  const dropped = record.status === FootballEditionStatus.EXPIRED || record.status === FootballEditionStatus.SKIPPED;
  const { publishBy } = footballSlot({ date, edition });
  const open = nowMs < publishBy.getTime();

  return !dropped && !isFootballEditionExhausted(record) && open;
}

function reachedAudience({ entry, query }: { entry: FootballEditionEntry; query: HistoryQuery }): boolean {
  const { videoId } = entry.record;
  const video = videoId === null ? undefined : query.videos.get(videoId);
  if (!video || video.dropped) {
    return false;
  }

  return video.published || stillPublishable({ entry, nowMs: query.nowMs });
}

function precedes({ entry, slot }: { entry: FootballEditionEntry; slot: FootballSlot }): boolean {
  const age = slot.startsAt.getTime() - entry.record.startsAtMs;
  const sameStream = isComedy(entry.edition) === isComedy(slot.edition);
  const recent = age > 0 && age <= EDITION_HISTORY_LOOKBACK_MS;

  return sameStream && recent;
}

/**
 * Tin và trận đã đưa, cùng mốc bản gần nhất, từ các bản trước đã đăng hoặc còn hạn đăng. Bản tin và tập hài tính riêng
 * vì tập hài kể lại chính các trận bản tin đã nêu.
 * @param query - các khung đã lưu, khung đang làm, giờ DB và trạng thái video
 * @returns không có bản trước thì `reportedResults` và `lastEditionAt` để trống
 */
export function footballHistory(query: HistoryQuery): FootballHistory {
  const { entries, slot } = query;
  const aired = entries.filter((entry) => precedes({ entry, slot }) && reachedAudience({ entry, query }));
  const used = aired.flatMap((entry) => entry.record.usedStories);
  if (aired.length === 0) {
    return { used, reportedResults: undefined, lastEditionAt: undefined };
  }

  const resultLists = aired.map((entry) => entry.record.resultIds);
  const uniqueResults = new Set(resultLists.flat());
  const reportedResults = [...uniqueResults];
  const starts = aired.map((entry) => entry.record.startsAtMs);
  const latestStart = Math.max(...starts);
  const lastEditionAt = new Date(latestStart);
  const matchKeys = aired.flatMap((entry) => entry.record.matchKeys ?? []);
  const uniqueMatches = new Set(matchKeys);
  const reportedMatches = uniqueMatches.size > 0 ? [...uniqueMatches] : undefined;

  return { used, reportedResults, reportedMatches, lastEditionAt };
}
