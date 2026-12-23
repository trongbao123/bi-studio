import { dispatchStudioRender } from "@/lib/web-artist/dispatch-render";
import { WEB_TEXT_MAX_ANSWERS, WEB_TEXT_MAX_BAD_ANSWERS, WEB_TEXT_NO_ENVELOPE_ERROR, WEB_TEXT_STALE_ERROR } from "./constants/web-text.constant";
import { WebTextFallbackReason } from "./enums/WebTextFallbackReason.enum";
import { WebTextStatus } from "./enums/WebTextStatus.enum";
import { composeRepairPrompt, composeTurnPrompt, newTurnId, readEnvelope, type WebTextEnvelope } from "./envelope";
import { defaultWebTextRecordDeps, syncWebTextRecords, type WebTextEntry } from "./records";
import { replayCandidate } from "./source";
import { WebTextConflictError } from "./web-text-conflict-error";
import type { WebTextCandidate, WebTextJob, WebTextRecord, WebTextRecordDeps, WebTextReplay, WebTextReply, WebTextStep } from "./web-text.types";

/** Phụ thuộc của hàng việc chữ. */
export interface WebTextQueueDeps extends WebTextRecordDeps {
  /** Phát lại metadata. */
  replay: (candidate: WebTextCandidate, answers: readonly unknown[]) => Promise<WebTextReplay>;
  /** Bắn render. */
  dispatch: (videoId: number) => Promise<boolean>;
  /** Sinh mã lượt. */
  newTurnId: () => string;
}

/** Phụ thuộc thật. */
export const defaultWebTextQueueDeps: WebTextQueueDeps = {
  ...defaultWebTextRecordDeps,
  replay: replayCandidate,
  dispatch: dispatchStudioRender,
  newTurnId,
};

/**
 * Ghi bản kế tiếp của bản ghi; bản ghi đã đổi từ lúc đọc thì coi như lượt cũ.
 * @param record - bản ghi đã đọc
 * @param patch - phần đổi
 * @param deps - phụ thuộc
 * @returns bản ghi mới
 * @throws {WebTextConflictError} khi có lượt khác vừa ghi
 */
async function advance(record: WebTextRecord, patch: Partial<WebTextRecord>, deps: WebTextQueueDeps): Promise<WebTextRecord> {
  const next = { ...record, ...patch, revision: record.revision + 1 };
  const isSaved = await deps.store.replaceRecord(next, record.revision);
  if (!isSaved) {
    throw new WebTextConflictError(WEB_TEXT_STALE_ERROR);
  }

  return next;
}

/**
 * Bắn render một lần cho bản ghi đã xong; không bắn được thì để lượt hỏi sau thử lại.
 * @param record - bản ghi không còn chờ
 * @param deps - phụ thuộc
 */
async function dispatchOnce(record: WebTextRecord, deps: WebTextQueueDeps): Promise<void> {
  if (record.dispatched) {
    return;
  }

  const claimed = await advance(record, { dispatched: true }, deps);
  let isDispatched = false;
  try {
    isDispatched = await deps.dispatch(record.videoId);
  } catch (error) {
    console.warn(`⚠ Dispatch render video #${record.videoId} lỗi, sẽ thử lại:`, error);
  }

  if (!isDispatched) {
    await advance(claimed, { dispatched: false }, deps);
  }
}

/**
 * Lùi về AI dòng lệnh và bắn render.
 * @param record - bản ghi đang chờ
 * @param patch - lý do và phần đếm
 * @param deps - phụ thuộc
 */
async function fallBack(record: WebTextRecord, patch: Partial<WebTextRecord>, deps: WebTextQueueDeps): Promise<void> {
  const saved = await advance(record, { ...patch, status: WebTextStatus.Fallback }, deps);

  await deps.store.releaseLease(record.videoId);
  await dispatchOnce(saved, deps);
}

/**
 * Phát lại; lỗi ngoài tín hiệu chờ (bản đã duyệt không đạt…) thì lùi dòng lệnh để video không kẹt.
 * @param entry - video và bản ghi
 * @param answers - câu trả lời đã lưu
 * @param deps - phụ thuộc
 * @returns kết quả phát lại, null khi đã lùi
 */
async function replayOrFallBack({ candidate, record }: WebTextEntry, answers: readonly unknown[], deps: WebTextQueueDeps): Promise<WebTextReplay | null> {
  try {
    return await deps.replay(candidate, answers);
  } catch (error) {
    const lastError = error instanceof Error ? error.message : String(error);
    console.warn(`⚠ Video #${record.videoId}: phát lại metadata lỗi, lùi AI dòng lệnh: ${lastError}`);
    await fallBack(record, { fallbackReason: WebTextFallbackReason.Error, lastError }, deps);

    return null;
  }
}

/** Dữ liệu giao một lượt. */
interface TurnIssue {
  /** Video và bản ghi. */
  entry: WebTextEntry;
  /** Bước đang chờ. */
  step: WebTextStep;
  /** Phần đổi kèm theo (câu trả lời, số đếm). */
  patch: Partial<WebTextRecord>;
  /** Lỗi của câu trước khi sửa trong cùng chat; rỗng = gửi prompt đầy đủ ở chat mới. */
  repairError: string;
}

/**
 * Lưu mã lượt và bước, rồi dựng việc cho extension.
 * @param issue - video, bước và phần đổi
 * @param deps - phụ thuộc
 * @returns việc
 */
async function issueTurn({ entry, step, patch, repairError }: TurnIssue, deps: WebTextQueueDeps): Promise<WebTextJob> {
  const { candidate, record } = entry;
  const turnId = patch.turnId ?? deps.newTurnId();
  const saved = await advance(record, { ...patch, turnId, step: step.index + 1, job: step.job }, deps);
  await deps.store.refreshLease(saved.videoId, deps.now());
  const sameChat = repairError.length > 0;
  const prompt = sameChat ? composeRepairPrompt({ error: repairError, turnId }) : composeTurnPrompt({ step, turnId });

  return { videoId: saved.videoId, turnId, title: candidate.chapterTitle, step: saved.step, prompt, sameChat };
}

/**
 * Giao việc metadata kế tiếp; đồng thời bắn lại render cho video đã xong mà chưa bắn được.
 * @param deps - phụ thuộc
 * @returns việc, hoặc null khi hết
 */
export async function claimNextWebText(deps: WebTextQueueDeps = defaultWebTextQueueDeps): Promise<{ job: WebTextJob | null }> {
  const entries = await syncWebTextRecords(undefined, deps);
  const ordered = entries.sort((first, second) => first.record.videoId - second.record.videoId);
  const settled = ordered.filter((entry) => entry.record.status !== WebTextStatus.Pending);
  for (const { record } of settled) {
    await dispatchOnce(record, deps);
  }

  const pending = ordered.filter((entry) => entry.record.status === WebTextStatus.Pending);
  for (const entry of pending) {
    const claimed = await deps.store.claimLease(entry.record.videoId, deps.now());
    if (!claimed) {
      continue;
    }

    const outcome = await replayOrFallBack(entry, entry.record.answers, deps);
    if (outcome?.step) {
      const job = await issueTurn({ entry, step: outcome.step, patch: {}, repairError: "" }, deps);

      return { job };
    }

    if (outcome?.result) {
      const saved = await advance(entry.record, { status: WebTextStatus.Ready, result: outcome.result }, deps);
      await dispatchOnce(saved, deps);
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

/** Câu trả lời đối chiếu với khuôn của bước. */
interface ValidatedAnswer {
  /** Dữ liệu đạt khuôn. */
  data?: unknown;
  /** Lỗi khi không đạt. */
  error: string;
}

/**
 * @param envelope - phong bì đã bóc
 * @param step - bước đang chờ
 * @returns dữ liệu đạt khuôn, hoặc lỗi
 */
function validateAnswer(envelope: WebTextEnvelope | null, step: WebTextStep): ValidatedAnswer {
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

/**
 * Câu sai khuôn: sửa một lần trong cùng chat, rồi một chat mới, rồi lùi dòng lệnh.
 * @param entry - video và bản ghi
 * @param step - bước đang chờ
 * @param error - lỗi của câu trả lời
 * @param deps - phụ thuộc
 * @returns lượt sửa hoặc báo đã lùi
 */
async function retryBadAnswer(entry: WebTextEntry, step: WebTextStep, error: string, deps: WebTextQueueDeps): Promise<WebTextReply> {
  const { record } = entry;
  const badAnswers = record.badAnswers + 1;
  const answerCount = record.answerCount + 1;
  const counts = { badAnswers, answerCount, lastTurnId: record.turnId, lastError: error };
  const isExhausted = badAnswers >= WEB_TEXT_MAX_BAD_ANSWERS || answerCount >= WEB_TEXT_MAX_ANSWERS;
  if (isExhausted) {
    await fallBack(record, { ...counts, fallbackReason: WebTextFallbackReason.TurnCap }, deps);

    return { done: true, fallback: true };
  }

  const isFirstBad = badAnswers === 1;
  const repairError = isFirstBad ? error : "";
  const job = await issueTurn({ entry, step, patch: { ...counts, turnId: deps.newTurnId() }, repairError }, deps);

  return { done: false, job };
}

/**
 * Câu đạt khuôn: cộng vào chuỗi phát lại, giao bước kế hoặc lưu kết quả và bắn render.
 * @param entry - video và bản ghi
 * @param stepAnswer - câu trả lời đạt khuôn
 * @param deps - phụ thuộc
 * @returns bước kế
 */
async function acceptAnswer(entry: WebTextEntry, stepAnswer: unknown, deps: WebTextQueueDeps): Promise<WebTextReply> {
  const { record } = entry;
  const answers = [...record.answers, stepAnswer];
  const answerCount = record.answerCount + 1;
  const counts = { answers, answerCount, badAnswers: 0, lastTurnId: record.turnId, lastError: "" };
  const outcome = await replayOrFallBack(entry, answers, deps);
  if (!outcome) {
    return { done: true, fallback: true };
  }

  if (!outcome.step) {
    const saved = await advance(record, { ...counts, status: WebTextStatus.Ready, result: outcome.result }, deps);

    await deps.store.releaseLease(record.videoId);
    await dispatchOnce(saved, deps);

    return { done: true };
  }

  if (answerCount >= WEB_TEXT_MAX_ANSWERS) {
    await fallBack(record, { ...counts, fallbackReason: WebTextFallbackReason.TurnCap }, deps);

    return { done: true, fallback: true };
  }

  const job = await issueTurn({ entry, step: outcome.step, patch: { ...counts, turnId: deps.newTurnId() }, repairError: "" }, deps);

  return { done: false, job };
}

/**
 * Gửi trùng lượt vừa xử lý: trả lại đúng bước đang chờ, không ghi thêm câu trả lời.
 * @param entry - video và bản ghi
 * @param deps - phụ thuộc
 * @returns bước hiện tại
 */
async function repeatReply(entry: WebTextEntry, deps: WebTextQueueDeps): Promise<WebTextReply> {
  const { record } = entry;
  if (record.status !== WebTextStatus.Pending) {
    const isFallback = record.status === WebTextStatus.Fallback;

    return isFallback ? { done: true, fallback: true } : { done: true };
  }

  const outcome = await replayOrFallBack(entry, record.answers, deps);
  if (!outcome?.step) {
    return { done: true };
  }

  const job = await issueTurn({ entry, step: outcome.step, patch: { turnId: record.turnId }, repairError: "" }, deps);

  return { done: false, job };
}

/**
 * Nhận một câu trả lời của extension.
 * @param submission - video, mã lượt và câu trả lời
 * @param deps - phụ thuộc
 * @returns bước kế cho extension
 * @throws {WebTextConflictError} khi sai lượt, truyện đã đổi hoặc việc không còn chờ
 */
export async function submitWebText({ videoId, turnId, answer }: WebTextSubmission, deps: WebTextQueueDeps = defaultWebTextQueueDeps): Promise<WebTextReply> {
  const [entry] = await syncWebTextRecords([videoId], deps);
  if (!entry) {
    throw new WebTextConflictError(WEB_TEXT_STALE_ERROR);
  }

  const { record } = entry;
  if (turnId === record.lastTurnId) {
    return repeatReply(entry, deps);
  }

  const envelope = readEnvelope(answer);
  const isWrongCode = envelope !== null && envelope.code !== turnId;
  const isCurrentTurn = record.status === WebTextStatus.Pending && turnId === record.turnId;
  if (!isCurrentTurn || isWrongCode) {
    throw new WebTextConflictError(WEB_TEXT_STALE_ERROR);
  }

  const outcome = await replayOrFallBack(entry, record.answers, deps);
  if (!outcome?.step) {
    return { done: true };
  }

  const validated = validateAnswer(envelope, outcome.step);
  if (validated.error) {
    return retryBadAnswer(entry, outcome.step, validated.error, deps);
  }

  return acceptAnswer(entry, validated.data, deps);
}

/**
 * Chủ kênh cho AI dòng lệnh làm thay ngay.
 * @param videoId - video
 * @param deps - phụ thuộc
 */
export async function requestCliFallback(videoId: number, deps: WebTextQueueDeps = defaultWebTextQueueDeps): Promise<void> {
  const [entry] = await syncWebTextRecords([videoId], deps);
  if (entry?.record.status === WebTextStatus.Pending) {
    await fallBack(entry.record, { fallbackReason: WebTextFallbackReason.Owner }, deps);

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
}

/**
 * Lưu lỗi gần nhất để Studio hiển thị; không tính vào trần câu trả lời.
 * @param failure - video và lỗi
 * @param deps - phụ thuộc
 */
export async function recordWebTextFailure({ videoId, message }: WebTextFailure, deps: WebTextQueueDeps = defaultWebTextQueueDeps): Promise<void> {
  const record = await deps.store.findRecord(videoId);
  if (record?.status !== WebTextStatus.Pending) {
    return;
  }

  await deps.store.replaceRecord({ ...record, revision: record.revision + 1, lastError: message }, record.revision);
}
