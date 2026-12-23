import { WEB_TEXT_WAIT_LIMIT_MS } from "./constants/web-text.constant";
import { WebTextStatus } from "./enums/WebTextStatus.enum";
import { isRenderBlocked, needsWebMetadata, storyHashOf } from "./candidate";
import { databaseWebTextStore } from "./store";
import type { WebTextCandidate, WebTextRecord, WebTextRecordDeps } from "./web-text.types";

/** Phụ thuộc thật: DB và đồng hồ hệ thống. */
export const defaultWebTextRecordDeps: WebTextRecordDeps = { store: databaseWebTextStore, now: () => new Date() };

/** Một video kèm bản ghi việc của nó. */
export interface WebTextEntry {
  /** Video. */
  candidate: WebTextCandidate;
  /** Bản ghi đã đồng bộ. */
  record: WebTextRecord;
}

/**
 * Bản ghi mới cho truyện hiện tại.
 * @param candidate - video
 * @param now - bây giờ
 * @param revision - số lần ghi
 * @returns bản ghi chờ browser
 */
function freshRecord(candidate: WebTextCandidate, now: Date, revision: number): WebTextRecord {
  const storyHash = storyHashOf(candidate);

  return {
    videoId: candidate.videoId, storyHash, revision, status: WebTextStatus.Pending, answers: [], answerCount: 0, badAnswers: 0, siteFailures: 0, replayFailures: 0,
    turnId: "", lastTurnId: "", step: 1, job: "", createdAt: now.toISOString(), dispatched: false, lastError: "",
  };
}

/**
 * @param record - bản ghi đang lưu
 * @param candidate - video
 * @returns true nếu bản ghi thuộc truyện cũ hoặc bản giữ đã dùng xong
 */
function isOutdated(record: WebTextRecord, candidate: WebTextCandidate): boolean {
  return record.status === WebTextStatus.Spent || record.storyHash !== storyHashOf(candidate);
}

/**
 * @param record - bản ghi đang lưu
 * @param now - bây giờ
 * @returns bản đã hết hạn chờ, hoặc null khi chưa tới hạn
 */
function expiredRecord(record: WebTextRecord, now: Date): WebTextRecord | null {
  const waitedMs = now.getTime() - Date.parse(record.createdAt);
  const isExpired = record.status === WebTextStatus.Pending && waitedMs > WEB_TEXT_WAIT_LIMIT_MS;
  if (!isExpired) {
    return null;
  }

  return { ...record, revision: record.revision + 1, status: WebTextStatus.Fallback };
}

/** Một video cần metadata kèm bản ghi đang lưu. */
interface SavedEntry {
  /** Video. */
  candidate: WebTextCandidate;
  /** Bản ghi đang lưu, null khi chưa có. */
  saved: WebTextRecord | null;
}

/**
 * Đọc hàng chờ bằng số truy vấn cố định: một cho video, một cho bản ghi của đúng các video đó.
 * @param videoIds - chỉ xét các video này; thiếu = mọi video xếp hàng
 * @param deps - phụ thuộc
 * @returns video cần metadata kèm bản ghi
 */
async function readQueue(videoIds: number[] | undefined, deps: WebTextRecordDeps): Promise<SavedEntry[]> {
  const candidates = await deps.store.listCandidates(videoIds);
  const candidateIds = candidates.map((candidate) => candidate.videoId);
  const records = await deps.store.listRecords(candidateIds);
  const recordPairs = records.map((record) => [record.videoId, record] as const);
  const recordsByVideo = new Map(recordPairs);
  const entries = candidates.map((candidate) => ({ candidate, saved: recordsByVideo.get(candidate.videoId) ?? null }));

  return entries.filter(({ candidate, saved }) => needsWebMetadata(candidate, saved));
}

/**
 * Lời kể chỉ kéo về cho bản ghi sắp tạo mới mà chương có hồ sơ người kể phải xét bằng chứng.
 * @param entries - hàng chờ
 * @param deps - phụ thuộc
 * @returns video bị lượt dựng chặn
 */
async function blockedVideoIds(entries: readonly SavedEntry[], deps: WebTextRecordDeps): Promise<Set<number>> {
  const unchecked = entries.filter(({ candidate, saved }) => candidate.elderProfile && (!saved || isOutdated(saved, candidate)));
  if (unchecked.length === 0) {
    return new Set();
  }

  const uncheckedIds = unchecked.map(({ candidate }) => candidate.videoId);
  const stories = await deps.store.loadStories(uncheckedIds);
  const blocked = unchecked.filter(({ candidate }) => isRenderBlocked(candidate, stories.get(candidate.videoId) ?? ""));

  const ids = blocked.map(({ candidate }) => candidate.videoId);

  return new Set(ids);
}

/**
 * Bản ghi mới, chương bị chặn thì lùi ngay để lượt dựng giữ nó như thường.
 * @param candidate - video
 * @param revision - số lần ghi
 * @param isBlocked - lượt dựng sẽ chặn
 * @param now - bây giờ
 * @returns bản ghi
 */
function openedRecord(candidate: WebTextCandidate, revision: number, isBlocked: boolean, now: Date): WebTextRecord {
  const record = freshRecord(candidate, now, revision);
  if (!isBlocked) {
    return record;
  }

  return { ...record, status: WebTextStatus.Fallback };
}

/**
 * Tạo, làm mới và hết hạn bản ghi của các video cần metadata; công tắc tắt thì không làm gì.
 * @param videoIds - chỉ xét các video này; thiếu = mọi video xếp hàng
 * @param deps - phụ thuộc
 * @returns video kèm bản ghi
 */
export async function syncWebTextRecords(videoIds: number[] | undefined, deps: WebTextRecordDeps = defaultWebTextRecordDeps): Promise<WebTextEntry[]> {
  const isEnabled = await deps.store.isEnabled();
  if (!isEnabled) {
    return [];
  }

  const queue = await readQueue(videoIds, deps);
  const blockedIds = await blockedVideoIds(queue, deps);
  const entries: WebTextEntry[] = [];
  for (const { candidate, saved } of queue) {
    const now = deps.now();
    const isBlocked = blockedIds.has(candidate.videoId);
    if (!saved) {
      const record = openedRecord(candidate, 1, isBlocked, now);
      await deps.store.insertRecord(record);
      entries.push({ candidate, record });
      continue;
    }

    const isStale = isOutdated(saved, candidate);
    const revised = isStale ? openedRecord(candidate, saved.revision + 1, isBlocked, now) : expiredRecord(saved, now);
    const isSaved = revised ? await deps.store.replaceRecord(revised, saved.revision) : false;
    const record = isSaved && revised ? revised : saved;

    if (isStale && isSaved) {
      await deps.store.releaseLease(candidate.videoId);
    }

    entries.push({ candidate, record });
  }

  return entries;
}

/**
 * Video đang chờ browser. Cổng render gọi hàm này nên đọc lỗi thì chạy như cũ thay vì chặn hàng đợi.
 * @param deps - phụ thuộc
 * @returns id video
 */
export async function waitingWebTextVideoIds(deps: WebTextRecordDeps = defaultWebTextRecordDeps): Promise<number[]> {
  try {
    const entries = await syncWebTextRecords(undefined, deps);
    const pending = entries.filter((entry) => entry.record.status === WebTextStatus.Pending);

    return pending.map((entry) => entry.record.videoId);
  } catch (error) {
    console.warn("⚠ Không đọc được hàng việc chữ, dựng như cũ:", error);

    return [];
  }
}

/**
 * @param videoId - video
 * @param deps - phụ thuộc
 * @returns true nếu chưa được dựng vì đang chờ browser
 */
export async function isAwaitingWebText(videoId: number, deps: WebTextRecordDeps = defaultWebTextRecordDeps): Promise<boolean> {
  try {
    const entries = await syncWebTextRecords([videoId], deps);

    return entries.some((entry) => entry.record.status === WebTextStatus.Pending);
  } catch (error) {
    console.warn("⚠ Không đọc được việc chữ của video, dựng như cũ:", error);

    return false;
  }
}

/**
 * Metadata đã làm trên browser cho đúng nội dung truyện đang dựng.
 * @param videoId - video
 * @param storyHash - dấu nội dung truyện đang dựng
 * @param deps - phụ thuộc
 * @returns metadata, hoặc null khi phải sinh bằng AI dòng lệnh
 */
export async function preparedWebMeta(videoId: number, storyHash: string, deps: WebTextRecordDeps = defaultWebTextRecordDeps): Promise<object | null> {
  const isEnabled = await deps.store.isEnabled();
  if (!isEnabled) {
    return null;
  }

  const record = await deps.store.findRecord(videoId);
  const isUsable = record?.status === WebTextStatus.Ready && record.storyHash === storyHash;
  if (!isUsable) {
    return null;
  }

  return record.result ?? null;
}

/**
 * Dọn sau khi video xuất xong hoặc hỏng hẳn: bản đạt giữ để dựng lại khỏi làm, bản giữ đánh dấu đã dùng, còn lại xoá.
 * Lỗi chỉ cảnh báo vì dọn dẹp không được làm hỏng video.
 * @param videoId - video
 * @param deps - phụ thuộc
 */
export async function releaseWebTextAfterRender(videoId: number, deps: WebTextRecordDeps = defaultWebTextRecordDeps): Promise<void> {
  try {
    const record = await deps.store.findRecord(videoId);
    if (!record) {
      return;
    }

    if (record.status !== WebTextStatus.Ready) {
      await deps.store.deleteRecord(videoId);

      return;
    }

    if (record.result?.metadataIssues?.length) {
      await deps.store.replaceRecord({ ...record, revision: record.revision + 1, status: WebTextStatus.Spent }, record.revision);
    }
  } catch (error) {
    console.warn("⚠ Chưa dọn được việc chữ của video:", error);
  }
}

/** Bước đang chờ của một video, để Studio hiển thị. */
export interface WebTextWait {
  /** Số thứ tự bước, từ 1. */
  step: number;
  /** Job AI của bước. */
  job: string;
  /** Lỗi gần nhất extension báo. */
  lastError: string;
}

/**
 * Chỉ đọc, dùng cho trang Studio.
 * @param videoIds - video cần xem
 * @param deps - phụ thuộc
 * @returns bước đang chờ theo video
 */
export async function webTextProgress(videoIds: number[], deps: WebTextRecordDeps = defaultWebTextRecordDeps): Promise<Map<number, WebTextWait>> {
  const isEnabled = videoIds.length > 0 && await deps.store.isEnabled();
  if (!isEnabled) {
    return new Map();
  }

  const records = await deps.store.listRecords(videoIds);
  const pending = records.filter((record) => record.status === WebTextStatus.Pending);
  const entries = pending.map(({ videoId, step, job, lastError }) => [videoId, { step, job, lastError }] as const);

  return new Map(entries);
}
