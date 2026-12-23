import { z } from "zod";
import { EDITION_HISTORY_LOOKBACK_MS } from "./constants/edition.constant";
import type { FootballSlot } from "./edition";
import { FootballEdition } from "./enums/FootballEdition.enum";
import { FootballEditionStatus } from "./enums/FootballEditionStatus.enum";
import type { UsedStory } from "./stories";

const usedStorySchema = z.object({ titles: z.array(z.string()), urls: z.array(z.string()), official: z.boolean(), publishedAt: z.string() });
const rowId = z.int().positive().nullable();

const NEEDS_SCRIPT: readonly FootballEditionStatus[] = [FootballEditionStatus.SCRIPTED, FootballEditionStatus.QUEUED, FootballEditionStatus.DONE];

const recordSchema = z
  .object({
    status: z.enum(FootballEditionStatus),
    token: z.string().nullable(),
    heartbeatAtMs: z.int(),
    attempts: z.int().positive(),
    startsAtMs: z.int(),
    expiresAtMs: z.int(),
    chapterId: rowId,
    videoId: rowId,
    usedStories: z.array(usedStorySchema),
    resultIds: z.array(z.int()),
    reason: z.string().nullable(),
    notified: z.boolean(),
  })
  .refine((record) => (record.chapterId === null) === (record.videoId === null), { error: "chapterId và videoId phải đi cùng nhau" })
  .refine((record) => record.chapterId !== null || !NEEDS_SCRIPT.includes(record.status), { error: "trạng thái này phải có chương" });

/** Giá trị app_settings của một khung. */
export type FootballEditionRecord = z.infer<typeof recordSchema>;

/** Một khung đã lưu kèm ngày và loại đọc từ khoá. */
export interface FootballEditionEntry {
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

/** Phần lịch sử truyền thẳng vào `collectFootballNews`. */
export interface FootballHistory {
  used: UsedStory[];
  reportedResults?: number[];
  lastEditionAt?: Date;
}

const isComedy = (edition: FootballEdition) => edition === FootballEdition.COMEDY;

function reachedScript({ record }: FootballEditionEntry): boolean {
  const dropped = record.status === FootballEditionStatus.EXPIRED || record.status === FootballEditionStatus.SKIPPED;

  return record.chapterId !== null && !dropped;
}

function precedes({ entry, slot }: { entry: FootballEditionEntry; slot: FootballSlot }): boolean {
  const age = slot.startsAt.getTime() - entry.record.startsAtMs;
  const sameStream = isComedy(entry.edition) === isComedy(slot.edition);
  const recent = age > 0 && age <= EDITION_HISTORY_LOOKBACK_MS;

  return sameStream && recent;
}

/**
 * Tin và trận đã đưa, cùng mốc bản gần nhất, từ các khung trước đã tới bước kịch bản. Bản tin và tập hài tính riêng
 * vì tập hài kể lại chính các trận bản tin đã nêu.
 * @param query - các khung đã lưu của bộ và khung đang làm
 * @returns không có bản trước thì `reportedResults` và `lastEditionAt` để trống
 */
export function footballHistory({ entries, slot }: { entries: FootballEditionEntry[]; slot: FootballSlot }): FootballHistory {
  const aired = entries.filter((entry) => reachedScript(entry) && precedes({ entry, slot }));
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

  return { used, reportedResults, lastEditionAt };
}
