import { dispatchStudioRender } from "@/lib/web-artist/dispatch-render";
import {
  WEB_TEXT_MAX_ANSWERS, WEB_TEXT_MAX_BAD_ANSWERS, WEB_TEXT_MAX_REPLAY_FAILURES, WEB_TEXT_MAX_SITE_FAILURES, WEB_TEXT_NO_ENVELOPE_ERROR, WEB_TEXT_REDISPATCH_MS, WEB_TEXT_STALE_ERROR,
} from "./constants/web-text.constant";
import { WebTextStatus } from "./enums/WebTextStatus.enum";
import { composeRepairPrompt, composeTurnPrompt, newTurnId, readEnvelope, type WebTextEnvelope } from "./envelope";
import { defaultWebTextRecordDeps, syncWebTextRecords, type WebTextEntry } from "./records";
import { replayMetadata, type WebTextMetadataSource } from "./replay";
import { loadMetadataSource } from "./source";
import { WebTextConflictError } from "./web-text-conflict-error";
import type { WebTextCandidate, WebTextJob, WebTextRecord, WebTextRecordDeps, WebTextReplay, WebTextReply, WebTextStep } from "./web-text.types";

/** Phụ thuộc của hàng việc chữ. */
export interface WebTextQueueDeps extends WebTextRecordDeps {
  /** Nạp truyện và ngữ cảnh phát hành; lỗi ở đây không làm mất câu đã có. */
  loadSource: (candidate: WebTextCandidate) => Promise<WebTextMetadataSource>;
  /** Phát lại metadata. */
  replay: (input: { source: WebTextMetadataSource; answers: readonly unknown[] }) => Promise<WebTextReplay>;
  /** Bắn render. */
  dispatch: (videoId: number) => Promise<boolean>;
  /** Sinh mã lượt. */
  newTurnId: () => string;
}

/** Phụ thuộc thật. */
export const defaultWebTextQueueDeps: WebTextQueueDeps = {
  ...defaultWebTextRecordDeps,
  loadSource: loadMetadataSource,
  replay: replayMetadata,
  dispatch: dispatchStudioRender,
  newTurnId,
};

async function advance({ record, patch, deps }: { record: WebTextRecord; patch: Partial<WebTextRecord>; deps: WebTextQueueDeps }): Promise<WebTextRecord> {
  const next = { ...record, ...patch, revision: record.revision + 1 };
  const isSaved = await deps.store.replaceRecord({ record: next, expectedRevision: record.revision });
  if (!isSaved) {
    throw new WebTextConflictError(WEB_TEXT_STALE_ERROR);
  }

  return next;
}

async function dispatchOnce({ record, deps }: { record: WebTextRecord; deps: WebTextQueueDeps }): Promise<boolean> {
  if (record.dispatched) {
    return true;
  }

  const claimed = { ...record, dispatched: true, revision: record.revision + 1 };
  const isClaimed = await deps.store.replaceRecord({ record: claimed, expectedRevision: record.revision });
  if (!isClaimed) {
    return true;
  }

  let isDispatched = false;
  try {
    isDispatched = await deps.dispatch(record.videoId);
  } catch (error) {
    console.warn(`⚠ Dispatch render video #${record.videoId} lỗi, sẽ thử lại:`, error);
  }

  if (!isDispatched) {
    const released = { ...claimed, dispatched: false, revision: claimed.revision + 1 };
    await deps.store.replaceRecord({ record: released, expectedRevision: claimed.revision });
  }

  return isDispatched;
}

async function fallBack({ record, patch, deps }: { record: WebTextRecord; patch: Partial<WebTextRecord>; deps: WebTextQueueDeps }): Promise<void> {
  const saved = await advance({ record, patch: { ...patch, status: WebTextStatus.Fallback }, deps });

  await deps.store.releaseLease(record.videoId);
  await dispatchOnce({ record: saved, deps });
}

async function replayOrFallBack({ candidate, record, answers, deps }: WebTextEntry & { answers: readonly unknown[]; deps: WebTextQueueDeps }): Promise<WebTextReplay | null> {
  const source = await deps.loadSource(candidate);
  try {
    return await deps.replay({ source, answers });
  } catch (error) {
    const lastError = error instanceof Error ? error.message : String(error);
    const replayFailures = record.replayFailures + 1;
    console.warn(`⚠ Video #${record.videoId}: phát lại metadata lỗi lần ${replayFailures}: ${lastError}`);
    if (replayFailures < WEB_TEXT_MAX_REPLAY_FAILURES) {
      await advance({ record, patch: { replayFailures, lastError }, deps });

      throw error;
    }

    await fallBack({ record, patch: { replayFailures, lastError }, deps });

    return null;
  }
}

interface TurnIssue {
  entry: WebTextEntry;
  step: WebTextStep;
  patch: Partial<WebTextRecord>;
  repairError: string;
}

async function issueTurn({ entry, step, patch, repairError, deps }: TurnIssue & { deps: WebTextQueueDeps }): Promise<WebTextJob> {
  const { candidate, record } = entry;
  const turnId = patch.turnId ?? deps.newTurnId();
  const saved = await advance({ record, patch: { ...patch, turnId, step: step.index + 1, job: step.job }, deps });
  await deps.store.refreshLease({ videoId: saved.videoId, now: deps.now() });
  const sameChat = repairError.length > 0;
  const prompt = sameChat ? composeRepairPrompt({ error: repairError, turnId }) : composeTurnPrompt({ step, turnId });

  return { videoId: saved.videoId, turnId, title: candidate.chapterTitle, step: saved.step, prompt, sameChat };
}

function needsDispatch({ candidate, record, now }: WebTextEntry & { now: Date }): boolean {
  const { meta, durationSec } = candidate;
  const isHalfBuilt = Boolean(meta?.lifeMetadataVersion) && durationSec === null;
  const dispatchedAt = meta?.renderDispatchedAt;
  const isRecent = dispatchedAt ? now.getTime() - Date.parse(dispatchedAt) < WEB_TEXT_REDISPATCH_MS : false;
  const isSettled = record.status !== WebTextStatus.Pending && !record.dispatched;

  return isSettled && !isHalfBuilt && !isRecent;
}

async function dispatchSettled({ entries, deps }: { entries: readonly WebTextEntry[]; deps: WebTextQueueDeps }): Promise<void> {
  const now = deps.now();
  const settled = entries.filter((entry) => needsDispatch({ ...entry, now }));
  for (const { record } of settled) {
    const isDispatched = await dispatchOnce({ record, deps });
    if (!isDispatched) {
      return;
    }
  }
}

async function claimTurn({ entry, deps }: { entry: WebTextEntry; deps: WebTextQueueDeps }): Promise<WebTextJob | null> {
  const claimed = await deps.store.claimLease({ videoId: entry.record.videoId, now: deps.now() });
  if (!claimed) {
    return null;
  }

  const outcome = await replayOrFallBack({ ...entry, answers: entry.record.answers, deps });
  if (outcome?.step) {
    return issueTurn({ entry, step: outcome.step, patch: {}, repairError: "", deps });
  }

  if (outcome?.result) {
    const saved = await advance({ record: entry.record, patch: { status: WebTextStatus.Ready, result: outcome.result }, deps });
    await dispatchOnce({ record: saved, deps });
  }

  return null;
}

/**
 * Giao việc metadata kế tiếp; hàng chờ đồng bộ đúng một lần và một video lỗi không chặn video sau.
 * @param deps - phụ thuộc
 * @returns việc, hoặc null khi hết
 */
export async function claimNextWebText(deps: WebTextQueueDeps = defaultWebTextQueueDeps): Promise<{ job: WebTextJob | null }> {
  const entries = await syncWebTextRecords({ videoIds: undefined, deps });
  const ordered = [...entries];
  ordered.sort((first, second) => first.record.videoId - second.record.videoId);
  await dispatchSettled({ entries: ordered, deps });

  const pending = ordered.filter((entry) => entry.record.status === WebTextStatus.Pending);
  for (const entry of pending) {
    try {
      const job = await claimTurn({ entry, deps });
      if (job) {
        return { job };
      }
    } catch (error) {
      console.warn(`⚠ Video #${entry.record.videoId}: chưa giao được việc chữ:`, error);
    }
  }

  return { job: null };
}

/** Một câu trả lời extension gửi về. */
export interface WebTextSubmission {
  /** Video. */
  videoId: number;
  /** Mã lượt đã nhận. */
  turnId: string;
  /** Nguyên văn câu trả lời. */
  answer: string;
}

interface ValidatedAnswer {
  data?: unknown;
  error: string;
}

function validateAnswer({ envelope, step }: { envelope: WebTextEnvelope | null; step: WebTextStep }): ValidatedAnswer {
  if (!envelope) {
    return { error: WEB_TEXT_NO_ENVELOPE_ERROR };
  }

  const parsed = step.schema.safeParse(envelope.data);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);

    const summary = problems.join("; ");

    return { error: summary };
  }

  return { data: parsed.data, error: "" };
}

async function retryBadAnswer({ entry, step, error, deps }: { entry: WebTextEntry; step: WebTextStep; error: string; deps: WebTextQueueDeps }): Promise<WebTextReply> {
  const { record } = entry;
  const badAnswers = record.badAnswers + 1;
  const answerCount = record.answerCount + 1;
  const counts = { badAnswers, answerCount, siteFailures: 0, replayFailures: 0, lastTurnId: record.turnId, lastError: error };
  const isExhausted = badAnswers >= WEB_TEXT_MAX_BAD_ANSWERS || answerCount >= WEB_TEXT_MAX_ANSWERS;
  if (isExhausted) {
    await fallBack({ record, patch: counts, deps });

    return { done: true, fallback: true };
  }

  const isFirstBad = badAnswers === 1;
  const repairError = isFirstBad ? error : "";
  const job = await issueTurn({ entry, step, patch: { ...counts, turnId: deps.newTurnId() }, repairError, deps });

  return { done: false, job };
}

async function acceptAnswer({ entry, stepAnswer, deps }: { entry: WebTextEntry; stepAnswer: unknown; deps: WebTextQueueDeps }): Promise<WebTextReply> {
  const { record } = entry;
  const answers = [...record.answers, stepAnswer];
  const answerCount = record.answerCount + 1;
  const counts = { answers, answerCount, badAnswers: 0, siteFailures: 0, replayFailures: 0, lastTurnId: record.turnId, lastError: "" };
  const outcome = await replayOrFallBack({ ...entry, answers, deps });
  if (!outcome) {
    return { done: true, fallback: true };
  }

  if (!outcome.step) {
    const saved = await advance({ record, patch: { ...counts, status: WebTextStatus.Ready, result: outcome.result }, deps });

    await deps.store.releaseLease(record.videoId);
    await dispatchOnce({ record: saved, deps });

    return { done: true };
  }

  if (answerCount >= WEB_TEXT_MAX_ANSWERS) {
    await fallBack({ record, patch: counts, deps });

    return { done: true, fallback: true };
  }

  const job = await issueTurn({ entry, step: outcome.step, patch: { ...counts, turnId: deps.newTurnId() }, repairError: "", deps });

  return { done: false, job };
}

async function repeatReply({ entry, deps }: { entry: WebTextEntry; deps: WebTextQueueDeps }): Promise<WebTextReply> {
  const { record } = entry;
  if (record.status !== WebTextStatus.Pending) {
    const isFallback = record.status === WebTextStatus.Fallback;

    return isFallback ? { done: true, fallback: true } : { done: true };
  }

  const outcome = await replayOrFallBack({ ...entry, answers: record.answers, deps });
  if (!outcome?.step) {
    return { done: true };
  }

  const job = await issueTurn({ entry, step: outcome.step, patch: { turnId: record.turnId }, repairError: "", deps });

  return { done: false, job };
}

/**
 * Nhận một câu trả lời của extension.
 * @param submission - video, mã lượt và câu trả lời
 * @param deps - phụ thuộc
 * @returns bước kế cho extension
 * @throws {WebTextConflictError} khi sai lượt, truyện đã đổi hoặc việc không còn chờ
 */
export async function submitWebText({ videoId, turnId, answer, deps = defaultWebTextQueueDeps }: WebTextSubmission & { deps?: WebTextQueueDeps }): Promise<WebTextReply> {
  const entries = await syncWebTextRecords({ videoIds: [videoId], deps });
  const entry = entries.at(0);
  if (!entry) {
    throw new WebTextConflictError(WEB_TEXT_STALE_ERROR);
  }

  const { record } = entry;
  if (turnId === record.lastTurnId) {
    return repeatReply({ entry, deps });
  }

  const envelope = readEnvelope(answer);
  const isWrongCode = envelope !== null && envelope.code !== turnId;
  const isCurrentTurn = record.status === WebTextStatus.Pending && turnId === record.turnId;
  if (!isCurrentTurn || isWrongCode) {
    throw new WebTextConflictError(WEB_TEXT_STALE_ERROR);
  }

  const outcome = await replayOrFallBack({ ...entry, answers: record.answers, deps });
  if (!outcome) {
    return { done: true, fallback: true };
  }

  if (!outcome.step) {
    return { done: true };
  }

  const validated = validateAnswer({ envelope, step: outcome.step });
  if (validated.error) {
    return retryBadAnswer({ entry, step: outcome.step, error: validated.error, deps });
  }

  return acceptAnswer({ entry, stepAnswer: validated.data, deps });
}

/**
 * Chủ kênh cho AI dòng lệnh làm thay ngay.
 * @param videoId - video
 * @param deps - phụ thuộc
 */
export async function requestCliFallback({ videoId, deps = defaultWebTextQueueDeps }: { videoId: number; deps?: WebTextQueueDeps }): Promise<void> {
  const entries = await syncWebTextRecords({ videoIds: [videoId], deps });
  const entry = entries.at(0);
  if (entry?.record.status === WebTextStatus.Pending) {
    await fallBack({ record: entry.record, patch: {}, deps });

    return;
  }

  await deps.dispatch(videoId);
}

/** Lỗi extension báo về. */
export interface WebTextFailure {
  /** Video. */
  videoId: number;
  /** Lỗi extension thấy. */
  message: string;
  /** ChatGPT hết lượt: chỉ ghi lỗi, không tính vào trần. */
  limit: boolean;
}

/**
 * Lưu lỗi để Studio hiển thị; lượt hỏng đủ trần thì lùi dòng lệnh sớm thay vì chờ hết hạn.
 * @param failure - video, lỗi và loại lỗi
 * @param deps - phụ thuộc
 */
export async function recordWebTextFailure({ videoId, message, limit, deps = defaultWebTextQueueDeps }: WebTextFailure & { deps?: WebTextQueueDeps }): Promise<void> {
  const record = await deps.store.findRecord(videoId);
  if (record?.status !== WebTextStatus.Pending) {
    return;
  }

  if (limit) {
    const noted = { ...record, revision: record.revision + 1, lastError: message };
    await deps.store.replaceRecord({ record: noted, expectedRevision: record.revision });

    return;
  }

  const siteFailures = record.siteFailures + 1;
  const answerCount = record.answerCount + 1;
  const counts = { siteFailures, answerCount, lastError: message };
  const isExhausted = siteFailures >= WEB_TEXT_MAX_SITE_FAILURES || answerCount >= WEB_TEXT_MAX_ANSWERS;
  if (isExhausted) {
    await fallBack({ record, patch: counts, deps });

    return;
  }

  const counted = { ...record, ...counts, revision: record.revision + 1 };
  await deps.store.replaceRecord({ record: counted, expectedRevision: record.revision });
}
