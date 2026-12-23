/** Hàm thuần của việc chữ (tiêu đề, mô tả): đối chiếu ô chat, đọc câu trả lời, kế hoạch sau lượt. */
import {
  MAX_WRITE_FAILURES, REPLY_TEXT_TAIL, STUDIO_RETRY_MS, WRITE_PAUSE_MS, isTransientStatus, newReplyText, scanJsonObject, writeVerdict,
} from "./lib.mjs";

/** Dòng kết của prompt chữ (khớp WEB_TEXT_SENTINEL của Studio). */
const TEXT_SENTINEL = "HẾT YÊU CẦU";

/** Số ký tự cuối phải khớp nguyên để coi ô chat đã nhận đủ. */
const COMPOSER_TAIL_CHARS = 200;

/** Khoảng trắng: ô soạn đổi xuống dòng thành đoạn nên so sánh bỏ hết. */
const WHITESPACE = /\s+/g;

/** Chỗ bắt đầu phong bì câu trả lời chữ. */
const ENVELOPE_START = /\{\s*"bi_answer"\s*:/g;

/**
 * Ô chat đã nhận đủ prompt chưa: đủ độ dài và đúng đoạn cuối (không tính khoảng trắng).
 * @param expected - prompt cần nhập
 * @param actual - chữ đang có trong ô chat
 * @returns true nếu không thiếu
 */
export function isComposerComplete(expected, actual) {
  const wanted = String(expected).replace(WHITESPACE, "");
  const typed = String(actual ?? "").replace(WHITESPACE, "");
  const hasLength = typed.length >= wanted.length;

  const tail = wanted.slice(-COMPOSER_TAIL_CHARS);
  const isComplete = hasLength && typed.endsWith(tail);

  return isComplete;
}

/**
 * @param json - chuỗi JSON đã cân ngoặc
 * @param turnId - mã lượt
 * @returns true nếu là JSON hợp lệ mang đúng mã lượt
 */
function carriesTurn(json, turnId) {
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
export function envelopeJson(text, turnId) {
  const starts = [...String(text ?? "").matchAll(ENVELOPE_START)].map((match) => match.index);
  const scanned = starts.map((start) => scanJsonObject(text, start));
  const matching = scanned.filter((json) => json !== null && carriesTurn(json, turnId));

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
export function replyAfterSentinel(baseline, current, turnId) {
  const marker = `${TEXT_SENTINEL} ${turnId}`;
  const found = current.lastIndexOf(marker);
  if (found < 0) {
    return newReplyText(baseline, current);
  }

  const reply = current.slice(found + marker.length);

  return reply.slice(-REPLY_TEXT_TAIL);
}

/**
 * Như writeVerdict, nhưng web còn đang nghĩ thì chữ đứng yên chưa phải câu trả lời.
 * @param observation - { json, tail, stableMs, isBusy }
 * @returns "json" | "limit" | "plain" | "wait"
 */
export function textVerdict(observation) {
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
export function interpretTextResult(status, replyBody) {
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
export function shouldAskText(state, now) {
  return Number(state.textPausedUntil ?? 0) <= now;
}

/**
 * Cập nhật trạng thái sau một việc chữ. Hết lượt chỉ tạm ngưng việc chữ.
 * @param input - { outcome, state, now }
 * @returns { patch, stopMessage, retryAfterMs }
 */
export function planAfterTextOutcome({ outcome, state, now }) {
  const cleared = { work: null, text: null };
  if (outcome.ok) {
    return { patch: { ...cleared, failures: 0, lastError: "" }, stopMessage: null, retryAfterMs: 0 };
  }

  if (outcome.stopped) {
    return { patch: cleared, stopMessage: null, retryAfterMs: 0 };
  }

  if (outcome.abandoned) {
    return { patch: { ...cleared, lastError: `Bỏ việc chữ: ${outcome.message}` }, stopMessage: null, retryAfterMs: 0 };
  }

  if (outcome.kind === "limit") {
    const lastError = `ChatGPT hết lượt, việc chữ thử lại sau: ${outcome.message}`;

    return { patch: { ...cleared, textPausedUntil: now + WRITE_PAUSE_MS, lastError }, stopMessage: null, retryAfterMs: 0 };
  }

  if (outcome.kind === "studio") {
    return { patch: { lastError: `${outcome.message} — giữ câu trả lời, gửi lại sau` }, stopMessage: null, retryAfterMs: STUDIO_RETRY_MS };
  }

  const failures = Number(state.failures) + 1;
  const stopMessage = failures >= MAX_WRITE_FAILURES ? `Dừng sau ${failures} lỗi liên tiếp: ${outcome.message}` : null;

  return { patch: { ...cleared, failures, lastError: outcome.message }, stopMessage, retryAfterMs: 0 };
}
