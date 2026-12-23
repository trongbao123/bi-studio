import { dispatchStudioRender } from "@/lib/web-artist/dispatch-render";
import {
  WEB_TEXT_MAX_ANSWERS, WEB_TEXT_MAX_BAD_ANSWERS, WEB_TEXT_MAX_REPLAY_FAILURES, WEB_TEXT_MAX_SITE_FAILURES, WEB_TEXT_NO_ENVELOPE_ERROR, WEB_TEXT_STALE_ERROR,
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
  replay: (source: WebTextMetadataSource, answers: readonly unknown[]) => Promise<WebTextReplay>;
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
 * Bắn render một lần cho bản ghi đã xong; bên khác đang bắn thì bỏ qua.
 * @param record - bản ghi không còn chờ
 * @param deps - phụ thuộc
 * @returns false khi đã thử mà không bắn được (thường là hết chỗ dựng)
 */
async function dispatchOnce(record: WebTextRecord, deps: WebTextQueueDeps): Promise<boolean> {
  if (record.dispatched) {
    return true;
  }

  const claimed = { ...record, dispatched: true, revision: record.revision + 1 };
  const isClaimed = await deps.store.replaceRecord(claimed, record.revision);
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
    await deps.store.replaceRecord(released, claimed.revision);
  }

  return isDispatched;
}

/**
 * Lùi về AI dòng lệnh và bắn render.
 * @param record - bản ghi đang chờ
 * @param patch - phần đếm và lỗi
 * @param deps - phụ thuộc
 */
async function fallBack(record: WebTextRecord, patch: Partial<WebTextRecord>, deps: WebTextQueueDeps): Promise<void> {
  const saved = await advance(record, { ...patch, status: WebTextStatus.Fallback }, deps);

  await deps.store.releaseLease(record.videoId);
  await dispatchOnce(saved, deps);
}

/**
 * Phát lại. Lỗi nạp nguồn ném thẳng ra; lỗi phát lại đếm dồn, đủ trần mới lùi dòng lệnh để DB chập chờn không bỏ câu đã có.
 * @param entry - video và bản ghi
 * @param answers - câu trả lời đã lưu
 * @param deps - phụ thuộc
 * @returns kết quả phát lại, null khi đã lùi
 * @throws khi lỗi còn dưới trần, để lượt sau thử lại
 */
async function replayOrFallBack({ candidate, record }: WebTextEntry, answers: readonly unknown[], deps: WebTextQueueDeps): Promise<WebTextReplay | null> {
  const source = await deps.loadSource(candidate);
  try {
    return await deps.replay(source, answers);
  } catch (error) {
    const lastError = error instanceof Error ? error.message : String(error);
    const replayFailures = record.replayFailures + 1;
    console.warn(`⚠ Video #${record.videoId}: phát lại metadata lỗi lần ${replayFailures}: ${lastError}`);
    if (replayFailures < WEB_TEXT_MAX_REPLAY_FAILURES) {
      await advance(record, { replayFailures, lastError }, deps);

      throw error;
    }

    await fallBack(record, { replayFailures, lastError }, deps);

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
 * Bắn lại render cho bản đã xong; hết chỗ thì dừng, lượt hỏi sau thử tiếp.
 * @param entries - hàng chờ đã đồng bộ
 * @param deps - phụ thuộc
 */
async function dispatchSettled(entries: readonly WebTextEntry[], deps: WebTextQueueDeps): Promise<void> {
  const settled = entries.filter((entry) => entry.record.status !== WebTextStatus.Pending && !entry.record.dispatched);
  for (const { record } of settled) {
    const isDispatched = await dispatchOnce(record, deps);
    if (!isDispatched) {
      return;
    }
  }
}

/**
 * Giữ chỗ một video và dựng lượt kế của nó.
 * @param entry - video còn chờ
 * @param deps - phụ thuộc
 * @returns việc, hoặc null khi video đang bị giữ hay không còn bước nào
 */
async function claimTurn(entry: WebTextEntry, deps: WebTextQueueDeps): Promise<WebTextJob | null> {
  const claimed = await deps.store.claimLease(entry.record.videoId, deps.now());
  if (!claimed) {
    return null;
  }

  const outcome = await replayOrFallBack(entry, entry.record.answers, deps);
  if (outcome?.step) {
    return issueTurn({ entry, step: outcome.step, patch: {}, repairError: "" }, deps);
  }

  if (outcome?.result) {
    const saved = await advance(entry.record, { status: WebTextStatus.Ready, result: outcome.result }, deps);
    await dispatchOnce(saved, deps);
  }

  return null;
}

/**
 * Giao việc metadata kế tiếp; hàng chờ đồng bộ đúng một lần và một video lỗi không chặn video sau.
 * @param deps - phụ thuộc
 * @returns việc, hoặc null khi hết
 */
export async function claimNextWebText(deps: WebTextQueueDeps = defaultWebTextQueueDeps): Promise<{ job: WebTextJob | null }> {
  const entries = await syncWebTextRecords(undefined, deps);
  const ordered = entries.sort((first, second) => first.record.videoId - second.record.videoId);
  await dispatchSettled(ordered, deps);

  const pending = ordered.filter((entry) => entry.record.status === WebTextStatus.Pending);
  for (const entry of pending) {
    try {
      const job = await claimTurn(entry, deps);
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
  const counts = { badAnswers, answerCount, siteFailures: 0, replayFailures: 0, lastTurnId: record.turnId, lastError: error };
  const isExhausted = badAnswers >= WEB_TEXT_MAX_BAD_ANSWERS || answerCount >= WEB_TEXT_MAX_ANSWERS;
  if (isExhausted) {
    await fallBack(record, counts, deps);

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
  const counts = { answers, answerCount, badAnswers: 0, siteFailures: 0, replayFailures: 0, lastTurnId: record.turnId, lastError: "" };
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
    await fallBack(record, counts, deps);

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
  if (!outcome) {
    return { done: true, fallback: true };
  }

  if (!outcome.step) {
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
    await fallBack(entry.record, {}, deps);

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
export async function recordWebTextFailure({ videoId, message, limit }: WebTextFailure, deps: WebTextQueueDeps = defaultWebTextQueueDeps): Promise<void> {
  const record = await deps.store.findRecord(videoId);
  if (record?.status !== WebTextStatus.Pending) {
    return;
  }

  if (limit) {
    await deps.store.replaceRecord({ ...record, revision: record.revision + 1, lastError: message }, record.revision);

    return;
  }

  const siteFailures = record.siteFailures + 1;
  const answerCount = record.answerCount + 1;
  const counts = { siteFailures, answerCount, lastError: message };
  const isExhausted = siteFailures >= WEB_TEXT_MAX_SITE_FAILURES || answerCount >= WEB_TEXT_MAX_ANSWERS;
  if (isExhausted) {
    await fallBack(record, counts, deps);

    return;
  }

  await deps.store.replaceRecord({ ...record, ...counts, revision: record.revision + 1 }, record.revision);
}
