import { inArray, like } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters } from "@/db/schema";
import {
  WEB_WRITE_DRAFT_PREFIX, WEB_WRITE_DRAFT_STATUS, WEB_WRITE_LEASE_MS, WEB_WRITE_LEASE_PREFIX, WEB_WRITE_QUEUE_PREVIEW,
  WEB_WRITE_STALL_MINUTES,
} from "./constants/web-writer.constant";
import { WebWriteEventKind } from "./enums/WebWriteEventKind.enum";
import { readLifeTarget } from "./life-target";
import { staleLifeWording } from "./life-wording";
import { ensurePromptPack } from "@/lib/prompts/store";
import { PromptPackError } from "@/lib/prompts/errors";
import { wordCount } from "./prompts";
import { listWebWriteCandidates } from "./web-writer";
import { readWebWriteLog, type WebWriteEvent } from "./web-writer-log";

/** Số mili giây một phút. */
const MS_PER_MINUTE = 60_000;

/**
 * Số phút trọn từ một mốc tới bây giờ.
 * @param since - mốc
 * @param now - bây giờ
 * @returns số phút, làm tròn xuống
 */
function minutesSince(since: Date, now: Date): number {
  const elapsedMs = now.getTime() - since.getTime();

  return Math.floor(elapsedMs / MS_PER_MINUTE);
}

/** Bản nháp đã gom trong `app_settings`, chỉ các trường trang theo dõi cần. */
interface SavedDraft {
  /** Nội dung đã gom. */
  content?: string;
  /** Số hồi đã nhận. */
  parts?: number;
}

/** Thông tin chương trang theo dõi cần. */
interface ChapterInfo {
  /** Tên chương. */
  title: string;
  /** Số chương trong bộ (quyết định độ dài mục tiêu). */
  number: number;
  /** Trạng thái chương. */
  status: string;
}

/** Số liệu đầu vào của một lượt viết đang chạy. */
export interface ActiveWriteInput {
  /** Lúc extension nhận chương. */
  claimedAt: Date;
  /** Lúc Studio nhận hồi gần nhất (hoặc lúc nhận chương khi chưa có hồi nào). */
  lastActivityAt: Date;
  /** Số từ đã gom. */
  words: number;
  /** Số hồi đã nhận. */
  parts: number;
  /** Độ dài mục tiêu của truyện. */
  target: number;
  /** Bây giờ. */
  now: Date;
}

/** Tiến độ một lượt viết đang chạy để hiển thị. */
export interface ActiveWriteSummary {
  /** Số từ đã gom. */
  words: number;
  /** Số hồi đã nhận. */
  parts: number;
  /** Độ dài mục tiêu. */
  target: number;
  /** Tỉ lệ số từ trên mục tiêu, tối đa 1. */
  progress: number;
  /** Số phút từ hồi gần nhất. */
  idleMinutes: number;
  /** Số phút còn lại trước khi chương bị giao lại cho lượt khác. */
  leaseLeftMinutes: number;
  /** Quá {@link WEB_WRITE_STALL_MINUTES} phút không có hồi mới. */
  isStalled: boolean;
  /** Số phút từ lúc nhận chương. */
  elapsedMinutes: number;
}

/** Chương đang được viết, kèm tiến độ. */
export interface ActiveWebWrite extends ActiveWriteSummary {
  /** Chương. */
  chapterId: number;
  /** Tên chương. */
  title: string;
  /** Web AI đang viết, theo sự kiện gần nhất. */
  site?: string;
}

/** Chương rút gọn để liệt kê. */
export interface WebWriteChapterRef {
  /** Chương. */
  id: number;
  /** Tên chương. */
  title: string;
}

/** Dòng nhật ký kèm tên chương. */
export interface WebWriteLogLine extends WebWriteEvent {
  /** Tên chương (rỗng khi chương đã xoá). */
  title: string;
}

/** Toàn bộ dữ liệu trang theo dõi viết bằng web. */
export interface WebWriterBoard {
  /** Các lượt viết đang chạy. */
  active: ActiveWebWrite[];
  /** Tổng số chương chờ viết. */
  queueCount: number;
  /** Vài chương sẽ được viết kế tiếp. */
  queue: WebWriteChapterRef[];
  /** Truyện web viết xong đang chờ chủ kênh duyệt. */
  awaitingApproval: WebWriteChapterRef[];
  /** Nhật ký, mới nhất trước. */
  log: WebWriteLogLine[];
  /** Nguồn prompt còn câu chữ cũ mà code không thay được. */
  staleWording: string[];
  /** Lý do chưa soi được câu chữ trong kho prompt; null khi đã soi. */
  wordingCheckFailure: string | null;
}

type WordingCheck = Pick<WebWriterBoard, "staleWording" | "wordingCheckFailure">;

async function loadWordingState(channelBibles: string[]): Promise<WordingCheck> {
  try {
    await ensurePromptPack();

    return { staleWording: staleLifeWording(channelBibles), wordingCheckFailure: null };
  } catch (error) {
    if (!(error instanceof PromptPackError)) {
      throw error;
    }

    const keys = [...error.missing, ...error.invalid].join(", ");

    return { staleWording: [], wordingCheckFailure: keys || "không đọc được kho" };
  }
}

/**
 * Tính tiến độ và tình trạng của một lượt viết đang chạy.
 * @param activeWrite - số liệu lượt viết
 * @returns tiến độ để hiển thị
 * @remarks Hạn giữ chương tính từ hồi gần nhất vì mỗi hồi nhận được đều gia hạn giữ chương.
 */
export function describeActiveWrite(activeWrite: ActiveWriteInput): ActiveWriteSummary {
  const { words, parts, target, now } = activeWrite;
  const idleMinutes = minutesSince(activeWrite.lastActivityAt, now);
  const elapsedMinutes = minutesSince(activeWrite.claimedAt, now);
  const leaseMinutes = WEB_WRITE_LEASE_MS / MS_PER_MINUTE;
  const leaseLeftMinutes = Math.max(0, leaseMinutes - idleMinutes);
  const progress = target > 0 ? Math.min(1, words / target) : 0;
  const isStalled = idleMinutes >= WEB_WRITE_STALL_MINUTES;

  return { words, parts, target, progress, idleMinutes, leaseLeftMinutes, isStalled, elapsedMinutes };
}

/**
 * Tên chương theo id.
 * @param chapterIds - các chương cần tên
 * @returns map id → tên
 */
async function chapterTitles(chapterIds: number[]): Promise<Map<number, ChapterInfo>> {
  const uniqueIds = [...new Set(chapterIds)];
  if (uniqueIds.length === 0) {
    return new Map();
  }

  const rows = await db().select({ id: chapters.id, title: chapters.title, number: chapters.number, status: chapters.status })
    .from(chapters).where(inArray(chapters.id, uniqueIds));
  const entries = rows.map((row) => [row.id, row] as const);

  return new Map(entries);
}

/**
 * Các lượt viết đang chạy: khoá giữ chương còn hạn, kèm bản nháp đã gom.
 * @param log - nhật ký để biết web nào đang viết
 * @param now - bây giờ
 * @returns lượt viết đang chạy, mới nhận trước
 */
async function loadActiveWrites(log: WebWriteEvent[], now: Date): Promise<ActiveWebWrite[]> {
  const leases = await db().select().from(appSettings).where(like(appSettings.key, `${WEB_WRITE_LEASE_PREFIX}%`));
  const freshLeases = leases.filter((lease) => now.getTime() - lease.updatedAt.getTime() < WEB_WRITE_LEASE_MS);
  const chapterIds = freshLeases.map((lease) => Number(lease.key.slice(WEB_WRITE_LEASE_PREFIX.length)));
  const draftKeys = chapterIds.map((chapterId) => `${WEB_WRITE_DRAFT_PREFIX}${chapterId}`);
  const drafts = draftKeys.length > 0 ? await db().select().from(appSettings).where(inArray(appSettings.key, draftKeys)) : [];
  const draftEntries = drafts.map((draft) => [draft.key, draft.value as SavedDraft] as const);
  const draftByKey = new Map(draftEntries);
  const chapterById = await chapterTitles(chapterIds);

  const targetReads = chapterIds.map((chapterId) => readLifeTarget({ chapterId, hasStarted: true }));
  const targets = await Promise.all(targetReads);

  const describeLease = (lease: typeof leases[number], index: number): ActiveWebWrite => {
    const chapterId = chapterIds[index];
    const chapter = chapterById.get(chapterId);
    const draft = draftByKey.get(draftKeys[index]);
    const claimedAtText = (lease.value as { claimedAt?: string }).claimedAt;
    const claimedAt = claimedAtText ? new Date(claimedAtText) : lease.updatedAt;
    const target = chapter ? targets[index] : 0;
    const words = wordCount(draft?.content ?? "");
    const parts = draft?.parts ?? 0;
    const summary = describeActiveWrite({ claimedAt, lastActivityAt: lease.updatedAt, words, parts, target, now });
    const site = latestSite(log, chapterId);
    const title = chapter?.title ?? "";

    return { ...summary, chapterId, title, site };
  };

  return freshLeases.map(describeLease);
}

/**
 * Web AI đã viết chương gần nhất theo nhật ký.
 * @param log - nhật ký, mới nhất trước
 * @param chapterId - chương
 * @returns mã web, undefined khi chưa biết
 */
function latestSite(log: WebWriteEvent[], chapterId: number): string | undefined {
  const latest = log.find((event) => event.chapterId === chapterId && event.site);

  return latest?.site;
}

/**
 * Truyện web viết xong (theo nhật ký) mà vẫn còn ở nháp chờ duyệt.
 * @param log - nhật ký
 * @param chapterById - thông tin chương
 * @returns chương chờ duyệt, mới viết xong trước
 */
function pickAwaitingApproval(log: WebWriteEvent[], chapterById: Map<number, ChapterInfo>): WebWriteChapterRef[] {
  const finishedIds = log.filter((event) => event.kind === WebWriteEventKind.Finished).map((event) => event.chapterId);
  const uniqueIds = [...new Set(finishedIds)];
  const draftIds = uniqueIds.filter((chapterId) => chapterById.get(chapterId)?.status === WEB_WRITE_DRAFT_STATUS);

  return draftIds.map((chapterId) => ({ id: chapterId, title: chapterById.get(chapterId)?.title ?? "" }));
}

/**
 * Gom dữ liệu trang theo dõi viết bằng web.
 * @param now - bây giờ
 * @returns bảng theo dõi
 */
export async function loadWebWriterBoard(now: Date = new Date()): Promise<WebWriterBoard> {
  const log = await readWebWriteLog();
  const active = await loadActiveWrites(log, now);
  const candidates = await listWebWriteCandidates();
  const activeIdList = active.map((write) => write.chapterId);
  const activeIds = new Set(activeIdList);
  const waiting = candidates.filter((candidate) => !activeIds.has(candidate.chapter.id));
  const queue = waiting.slice(0, WEB_WRITE_QUEUE_PREVIEW).map(({ chapter }) => ({ id: chapter.id, title: chapter.title }));
  const loggedIds = log.map((event) => event.chapterId);
  const chapterById = await chapterTitles(loggedIds);
  const awaitingApproval = pickAwaitingApproval(log, chapterById);
  const logLines = log.map((event) => ({ ...event, title: chapterById.get(event.chapterId)?.title ?? "" }));

  const channelBibles = candidates.map((candidate) => candidate.series.bible);
  const wordingCheck = await loadWordingState(channelBibles);

  return { active, queueCount: waiting.length, queue, awaitingApproval, log: logLines, ...wordingCheck };
}
