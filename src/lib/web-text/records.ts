import { WEB_TEXT_WAIT_LIMIT_MS } from "./constants/web-text.constant";
import { WebTextFallbackReason } from "./enums/WebTextFallbackReason.enum";
import { WebTextStatus } from "./enums/WebTextStatus.enum";
import { needsWebMetadata, storyHashOf } from "./candidate";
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
    videoId: candidate.videoId, storyHash, revision, status: WebTextStatus.Pending, answers: [], answerCount: 0, badAnswers: 0,
    turnId: "", lastTurnId: "", step: 1, job: "", createdAt: now.toISOString(), dispatched: false, lastError: "",
  };
}

/**
 * Bản ghi đúng với truyện và thời hạn hiện tại.
 * @param record - bản ghi đang lưu
 * @param candidate - video
 * @param now - bây giờ
 * @returns bản ghi cần lưu, hoặc null khi không đổi
 */
function revisedRecord(record: WebTextRecord, candidate: WebTextCandidate, now: Date): WebTextRecord | null {
  const revision = record.revision + 1;
  const isStale = record.status === WebTextStatus.Spent || record.storyHash !== storyHashOf(candidate);
  if (isStale) {
    return freshRecord(candidate, now, revision);
  }

  const waitedMs = now.getTime() - Date.parse(record.createdAt);
  const isExpired = record.status === WebTextStatus.Pending && waitedMs > WEB_TEXT_WAIT_LIMIT_MS;
  if (!isExpired) {
    return null;
  }

  return { ...record, revision, status: WebTextStatus.Fallback, fallbackReason: WebTextFallbackReason.Timeout };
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

  const candidates = await deps.store.listCandidates(videoIds);
  const entries: WebTextEntry[] = [];
  for (const candidate of candidates) {
    const saved = await deps.store.findRecord(candidate.videoId);
    if (!needsWebMetadata(candidate, saved)) {
      continue;
    }

    const now = deps.now();
    if (!saved) {
      const record = freshRecord(candidate, now, 1);
      await deps.store.insertRecord(record);
      entries.push({ candidate, record });
      continue;
    }

    const revised = revisedRecord(saved, candidate, now);
    const isSaved = revised ? await deps.store.replaceRecord(revised, saved.revision) : false;
    const record = isSaved && revised ? revised : saved;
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
