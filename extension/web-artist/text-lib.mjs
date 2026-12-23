import {
  LIMIT_NOTICE_MS, REPLY_TEXT_TAIL, STUDIO_RETRY_MS, WRITE_PAUSE_MS, isTransientStatus, newReplyText, scanJsonObject, writeVerdict,
} from "./lib.mjs";

const TEXT_SENTINEL = "HẾT YÊU CẦU";

const WHITESPACE = /\s+/g;

const ENVELOPE_START = /\{\s*"bi_answer"\s*:/g;

/**
 * Ô chat đã nhận đúng prompt chưa: toàn văn khớp sau khi bỏ khoảng trắng; lệch một chữ cũng gửi bằng tệp.
 * @param expected - prompt cần nhập
 * @param actual - chữ đang có trong ô chat
 * @returns true nếu khớp hoàn toàn
 */
export function isComposerComplete({ expected, actual }) {
  const wanted = String(expected).replace(WHITESPACE, "");
  const typed = String(actual ?? "").replace(WHITESPACE, "");

  return typed === wanted;
}

function carriesTurn({ json, turnId }) {
  try {
    return JSON.parse(json).bi_answer === turnId;
  } catch {
    return false;
  }
}

/**
 * @param text - chữ trang
 * @param turnId - mã lượt đang chờ
 * @returns JSON trả lời hoàn chỉnh của đúng lượt này, hoặc null
 */
export function envelopeJson({ text, turnId }) {
  const starts = [...String(text ?? "").matchAll(ENVELOPE_START)].map((match) => match.index);
  const scanned = starts.map((start) => scanJsonObject(text, start));
  const matching = scanned.filter((json) => json !== null && carriesTurn({ json, turnId }));

  const latest = matching.at(-1) ?? null;

  return latest;
}

/**
 * Chữ web trả lời sau prompt: phần sau dòng kết, để chữ trong truyện vọng lại không bị đọc thành báo hết lượt.
 * @param baseline - chữ trang trước khi gửi
 * @param current - chữ hiện tại
 * @param turnId - mã lượt
 * @returns đuôi phần trả lời
 */
export function replyAfterSentinel({ baseline, current, turnId }) {
  const marker = `${TEXT_SENTINEL} ${turnId}`;
  const found = current.lastIndexOf(marker);
  if (found < 0) {
    return newReplyText(baseline, current);
  }

  const reply = current.slice(found + marker.length);

  return reply.slice(-REPLY_TEXT_TAIL);
}

const TOO_LONG_PATTERN = /(message|tin nhắn)[^.\n]{0,40}(too long|quá dài)/i;

/**
 * Như writeVerdict, nhưng web còn đang nghĩ thì chữ đứng yên chưa phải câu trả lời.
 * @param observation - { json, tail, stableMs, isBusy }
 * @returns "json" | "limit" | "plain" | "wait" | "too-long"
 */
export function textVerdict(observation) {
  const { json, tail, stableMs, isBusy } = observation;
  const isSettledText = !json && !isBusy && stableMs >= LIMIT_NOTICE_MS;
  if (isSettledText && TOO_LONG_PATTERN.test(tail)) {
    return "too-long";
  }

  const verdict = writeVerdict(observation);
  const isStillThinking = verdict === "plain" && observation.isBusy;

  return isStillThinking ? "wait" : verdict;
}

/**
 * Hiểu trả lời của /api/web-text/result.
 * @param status - mã HTTP
 * @param replyBody - JSON trả về
 * @returns { kind: "job", job } | { kind: "done" } | { kind: "abandoned"|"rejected"|"retry", message }
 */
export function interpretTextResult({ status, replyBody }) {
  const errorText = replyBody?.error ?? `Studio trả HTTP ${status}`;
  if (status === 409) {
    return { kind: "abandoned", message: errorText };
  }

  if (isTransientStatus(status)) {
    return { kind: "retry", message: errorText };
  }

  if (status !== 200) {
    return { kind: "rejected", message: errorText };
  }

  if (replyBody?.done) {
    return { kind: "done" };
  }

  return replyBody?.job ? { kind: "job", job: replyBody.job } : { kind: "rejected", message: "Studio không giao lượt kế" };
}

/**
 * Có hỏi Studio việc chữ không: không đang tạm ngưng vì hết lượt.
 * @param state - trạng thái extension
 * @param now - Date.now()
 * @returns true nếu hỏi /api/web-text/next
 */
export function shouldAskText({ state, now }) {
  return Number(state.textPausedUntil ?? 0) <= now;
}

const TEXT_RETRY_PAUSE_MS = 5 * 60_000;

const TEXT_BACKOFF_STEPS = 6;

const TEXT_STUDIO_RETRIES = 3;

function planAfterStudioError({ outcome, state, now }) {
  const retries = Number(state.textStudioRetries ?? 0) + 1;
  if (retries < TEXT_STUDIO_RETRIES) {
    const lastError = `${outcome.message} — giữ câu trả lời, gửi lại sau`;

    return { patch: { lastError, textStudioRetries: retries }, stopMessage: null, retryAfterMs: STUDIO_RETRY_MS, dropActive: false };
  }

  const lastError = `Bỏ câu trả lời sau ${retries} vòng Studio lỗi: ${outcome.message}`;
  const patch = { work: null, text: null, textStudioRetries: 0, textPausedUntil: now + TEXT_RETRY_PAUSE_MS, lastError };

  return { patch, stopMessage: null, retryAfterMs: 0, dropActive: true };
}

/**
 * Cập nhật trạng thái sau một việc chữ. Lỗi việc chữ có bộ đếm riêng và không bao giờ dừng vòng lặp.
 * @param input - { outcome, state, now }
 * @returns { patch, stopMessage, retryAfterMs, dropActive }
 */
export function planAfterTextOutcome({ outcome, state, now }) {
  const cleared = { work: null, text: null };
  const settled = { stopMessage: null, retryAfterMs: 0, dropActive: false };
  if (outcome.ok) {
    return { ...settled, patch: { ...cleared, textFailures: 0, textStudioRetries: 0, lastError: "" } };
  }

  if (outcome.stopped) {
    return { ...settled, patch: cleared };
  }

  if (outcome.abandoned) {
    return { ...settled, patch: { ...cleared, lastError: `Bỏ việc chữ: ${outcome.message}` } };
  }

  if (outcome.kind === "limit") {
    const lastError = `ChatGPT hết lượt, việc chữ thử lại sau: ${outcome.message}`;

    return { ...settled, patch: { ...cleared, textPausedUntil: now + WRITE_PAUSE_MS, lastError } };
  }

  if (outcome.kind === "studio") {
    return planAfterStudioError({ outcome, state, now });
  }

  const textFailures = Number(state.textFailures ?? 0) + 1;
  const textPausedUntil = now + TEXT_RETRY_PAUSE_MS * Math.min(textFailures, TEXT_BACKOFF_STEPS);

  return { ...settled, patch: { ...cleared, textFailures, textPausedUntil, lastError: outcome.message } };
}
