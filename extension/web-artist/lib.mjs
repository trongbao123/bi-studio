/** Cạnh ngắn nhất (px) để một ảnh trong trang được coi là ảnh vẽ, loại avatar/biểu tượng. */
export const MIN_ARTWORK_SIDE = 256;

/** Mẫu câu báo hết hạn mức tạo ảnh (tiếng Anh + tiếng Việt). */
const LIMIT_PATTERNS = [
  /reached (?:the |your )?(?:image )?(?:generation )?(?:limit|cap)/i,
  /hit (?:the |your )?(?:image )?(?:generation )?limit/i,
  /(?:image generation|image creation) limit/i,
  /(?:can'?t|cannot|unable to) (?:create|generate) (?:more )?images? (?:right now|until|for)/i,
  /try again (?:in|after|later|tomorrow)/i,
  /(?:đạt|hết|chạm) (?:giới hạn|hạn mức)/i,
  /(?:giới hạn|hạn mức) (?:tạo|vẽ) ảnh/i,
  /thử lại (?:sau|vào|lúc)/i,
];

/** Mẫu câu từ chối / không vẽ được. */
const REFUSAL_PATTERNS = [
  /(?:can'?t|cannot|unable to) (?:create|generate|make) (?:that|this|the) image/i,
  /content policy|violates? (?:our|the) (?:content )?policies/i,
  /không thể (?:tạo|vẽ)/i,
  /vi phạm chính sách/i,
];

/** Nhãn khung hình theo tỉ lệ khung server giao (server là nguồn duy nhất của câu chỉ thị khung trong prompt). */
const FRAME_LABELS = { "16:9": "ngang 16:9", "9:16": "dọc 9:16", "1:1": "vuông 1:1" };

/** Hạn chờ tối thiểu / tối đa / mặc định (ms) trước khi hỏi lại /next khi còn mục bị giữ chỗ. */
const MIN_RETRY_MS = 5_000;
const MAX_RETRY_MS = 300_000;
const DEFAULT_RETRY_MS = 60_000;

const SERVER_ERROR_STATUS = 500;

/** Mã HTTP khi Studio chưa có endpoint. */
const HTTP_NOT_FOUND = 404;

/** Mã giả báo không có trả lời HTTP nào (fetch bị reject vì lỗi mạng). */
export const NETWORK_ERROR_STATUS = 0;

const IMAGE_HOSTS = ["chatgpt.com", "oaiusercontent.com", "openai.com"];

/**
 * Nhãn khung hình theo tỉ lệ server giao.
 * @param aspect - "16:9" | "9:16" | "1:1"
 * @returns nhãn tiếng Việt, hoặc null khi tỉ lệ lạ
 */
export function frameLabel(aspect) {
  return FRAME_LABELS[aspect] ?? null;
}

/**
 * Câu khung hình "khung <nhãn> (<rộng>x<cao>), " — rỗng khi thiếu kích thước hoặc tỉ lệ, để không chèn chỉ thị trái với prompt của server.
 * @param job - mục nhận từ /next
 * @returns đoạn chèn vào câu yêu cầu (có thể rỗng)
 */
function frameClause(job) {
  const label = frameLabel(job.aspect);
  const hasSize = Number.isFinite(job.width) && Number.isFinite(job.height) && job.width > 0 && job.height > 0;
  if (!label || !hasSize) {
    return "";
  }

  return `khung ${label} (${job.width}x${job.height}), `;
}

/**
 * Dựng câu lệnh dán vào ChatGPT: prompt của Studio + yêu cầu một ảnh, không chữ (kèm khung nếu server giao đủ tỉ lệ và kích thước).
 * @param job - mục nhận từ /next (prompt, width, height, aspect)
 * @returns chuỗi dán vào ô chat
 */
export function buildDrawPrompt(job) {
  const lines = [
    String(job.prompt).trim(),
    "",
    `Yêu cầu: vẽ đúng 1 ảnh, ${frameClause(job)}không chữ, không logo, không chú thích. Vẽ ngay, đừng hỏi lại.`,
  ];

  return lines.join("\n");
}

/**
 * Mã trả lời có đáng thử lại không: lỗi mạng hoặc lỗi máy chủ (4xx là lỗi của yêu cầu, thử lại cũng vậy).
 * @param status - mã HTTP, hoặc NETWORK_ERROR_STATUS khi không có trả lời
 * @returns true nếu thử lại có thể thành công
 */
export function isTransientStatus(status) {
  const isNetworkError = status === NETWORK_ERROR_STATUS;
  const isServerError = status >= SERVER_ERROR_STATUS;

  return isNetworkError || isServerError;
}

/**
 * Trả lời /next có phải lỗi không: lỗi mạng/máy chủ, thân không đọc được (không phải JSON), hoặc mã khác 200 mà không có việc.
 * @param status - mã HTTP
 * @param replyBody - JSON trả về, null khi không đọc được
 * @returns true nếu là lỗi
 */
function isFailedReply(status, replyBody) {
  const isTransient = isTransientStatus(status);
  const isUnreadable = !replyBody;
  const isRejected = status !== 200 && !replyBody?.job;

  return isTransient || isUnreadable || isRejected;
}

/**
 * Thời gian chờ trước khi hỏi lại /next, kẹp trong khoảng cho phép.
 * @param retryAfterMs - gợi ý của server
 * @returns mili giây
 */
function retryDelayMs(retryAfterMs) {
  const requested = Number.isFinite(retryAfterMs) ? retryAfterMs : DEFAULT_RETRY_MS;

  return Math.min(MAX_RETRY_MS, Math.max(MIN_RETRY_MS, requested));
}

/**
 * Hiểu trả lời hợp lệ của /next: có việc, còn mục bị giữ chỗ, hoặc hết việc thật.
 * @param replyBody - JSON trả về
 * @returns { kind: "job", job } | { kind: "wait", ms } | { kind: "idle" }
 */
function interpretServedReply(replyBody) {
  if (replyBody.job) {
    return { kind: "job", job: replyBody.job };
  }

  const isHeldBack = Number(replyBody.waiting) > 0;

  return isHeldBack ? { kind: "wait", ms: retryDelayMs(replyBody.retryAfterMs) } : { kind: "idle" };
}

/**
 * Hiểu trả lời của /next.
 * @param status - mã HTTP
 * @param replyBody - JSON trả về
 * @returns { kind: "job", job } | { kind: "wait", ms } (còn mục bị giữ chỗ, hỏi lại sau) | { kind: "idle" } (hết việc thật) | { kind: "error", message }
 */
export function interpretNextReply(status, replyBody) {
  if (!isFailedReply(status, replyBody)) {
    return interpretServedReply(replyBody);
  }

  if (status === NETWORK_ERROR_STATUS) {
    return { kind: "error", message: "Không kết nối được Studio (lỗi mạng)" };
  }

  const errorText = replyBody?.error ?? "";
  const detail = errorText ? `: ${errorText}` : "";

  return { kind: "error", message: `Studio trả HTTP ${status}${detail}` };
}

/**
 * Số lần /next lỗi liên tiếp sau một trả lời: lỗi cộng thêm một, trả lời khác xoá đếm.
 * @param streak - số lỗi liên tiếp trước đó
 * @param reply - kết quả của interpretNextReply
 * @returns số lỗi liên tiếp mới
 */
export function nextErrorStreakAfter(streak, reply) {
  return reply.kind === "error" ? streak + 1 : 0;
}

/**
 * Trạng thái lượt vẽ theo mã background hỏi; chỉ đọc, không xoá kết quả (xoá bằng settleRun sau khi background xác nhận đã nhận).
 * @param run - { token, outcome } hiện tại của content script, hoặc null
 * @param token - mã lượt vẽ background đang chờ
 * @returns { state: "running" } | { state: "done", outcome } | { state: "none" }
 */
export function runStatusFor(run, token) {
  if (!run || run.token !== token) {
    return { state: "none" };
  }

  if (!run.outcome) {
    return { state: "running" };
  }

  return { state: "done", outcome: run.outcome };
}

/**
 * Lượt vẽ còn lại sau khi background xác nhận đã nhận kết quả của `token`.
 * @param run - { token, outcome } hiện tại, hoặc null
 * @param token - mã lượt vẽ đã được nhận
 * @returns null khi đúng lượt đó (xoá), còn lại giữ nguyên
 */
export function settleRun(run, token) {
  if (run?.token === token) {
    return null;
  }

  return run;
}

/**
 * Quyết định làm gì với việc đang vẽ dở lưu trong storage khi worker mới dậy.
 * @param active - { videoId, file, token, tabId, startedAt } hoặc null
 * @param now - Date.now()
 * @param waitMs - hạn chờ ảnh tối đa
 * @returns { action: "none" } | { action: "wait", remainingMs } | { action: "expired" }
 */
export function planActiveWait(active, now, waitMs) {
  if (!active) {
    return { action: "none" };
  }

  const remainingMs = waitMs - (now - active.startedAt);
  if (remainingMs <= 0) {
    return { action: "expired" };
  }

  return { action: "wait", remainingMs };
}

/**
 * URL ảnh có thuộc host ChatGPT/OpenAI (https) không.
 * @param url - địa chỉ ảnh
 * @returns true nếu được phép tải
 */
export function isAllowedImageHost(url) {
  try {
    const parsed = new URL(url);
    const isSecure = parsed.protocol === "https:";
    const isKnownHost = IMAGE_HOSTS.some((host) => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`));

    return isSecure && isKnownHost;
  } catch {
    return false;
  }
}

/**
 * Ghi nhận một quan sát để đo "giữ nguyên bao lâu" theo thời gian thực (trang ẩn bị bóp timer thì đếm lượt poll sẽ sai).
 * @param tracker - { key, since } trước đó hoặc null
 * @param key - giá trị quan sát hiện tại
 * @param now - Date.now()
 * @returns tracker mới; giữ `since` khi key không đổi
 */
export function trackStable(tracker, key, now) {
  if (tracker && tracker.key === key) {
    return tracker;
  }

  return { key, since: now };
}

/**
 * Giá trị đã giữ nguyên đủ lâu chưa.
 * @param tracker - { key, since } hoặc null
 * @param now - Date.now()
 * @param holdMs - thời gian cần giữ
 * @returns true nếu đã giữ ≥ holdMs
 */
export function hasHeldFor(tracker, now, holdMs) {
  return Boolean(tracker) && now - tracker.since >= holdMs;
}

/**
 * Chọn ảnh lớn nhất (theo diện tích gốc) trong danh sách ứng viên của lượt trả lời mới nhất.
 * @param candidates - [{ src, width, height }]
 * @returns ứng viên lớn nhất đủ cạnh tối thiểu, hoặc null
 */
export function pickLargestImage(candidates) {
  let best = null;
  for (const candidate of candidates ?? []) {
    const shortSide = Math.min(candidate.width, candidate.height);
    if (!candidate.src || shortSide < MIN_ARTWORK_SIDE) {
      continue;
    }

    const area = candidate.width * candidate.height;
    if (!best || area > best.width * best.height) {
      best = candidate;
    }
  }

  return best;
}

/** Trần ký tự chữ trả lời đem đi phân loại (hạn mức/từ chối). */
export const REPLY_TEXT_TAIL = 600;

/**
 * Ảnh MỚI lớn nhất trên trang: bỏ mọi ảnh đã có trước khi gửi prompt. Không dựa khung lượt trả lời
 * (trang ChatGPT 20/12/2026 không có article hay vai assistant; ảnh là thẻ img src blob:).
 * @param candidates - { src, width, height } của các ảnh đã tải xong
 * @param knownSrcs - src các ảnh có sẵn trước khi gửi
 * @returns ảnh mới lớn nhất hoặc null
 */
export function pickNewArtwork(candidates, knownSrcs) {
  const fresh = (candidates ?? []).filter((candidate) => !knownSrcs.has(candidate.src));

  return pickLargestImage(fresh);
}

/**
 * Phần chữ trang hiện thêm sau khi gửi prompt; trang thay hẳn nội dung thì lấy đuôi REPLY_TEXT_TAIL ký tự.
 * @param baseline - chữ của trang trước khi gửi
 * @param current - chữ hiện tại
 * @returns chữ mới (tối đa REPLY_TEXT_TAIL ký tự)
 */
export function newReplyText(baseline, current) {
  const text = String(current ?? "");
  const isAppended = text.startsWith(baseline);
  const added = isAppended ? text.slice(baseline.length) : text;

  return added.slice(-REPLY_TEXT_TAIL);
}

/**
 * Phân loại chữ trong lượt trả lời khi chưa có ảnh.
 * @param text - nội dung lượt trả lời
 * @returns "limit" (hết hạn mức) | "failed" (từ chối/không vẽ được) | null (chưa rõ)
 */
export function classifyReplyText(text) {
  const content = String(text ?? "");
  if (LIMIT_PATTERNS.some((pattern) => pattern.test(content))) {
    return "limit";
  }

  if (REFUSAL_PATTERNS.some((pattern) => pattern.test(content))) {
    return "failed";
  }

  return null;
}

/**
 * Cắt thông điệp lỗi theo trần của /event.
 * @param message - thông điệp
 * @param max - trần ký tự
 * @returns chuỗi đã cắt
 */
export function clampMessage(message, max = 500) {
  return String(message ?? "").slice(0, max);
}

/**
 * Tiến độ hiển thị trên huy hiệu.
 * @param done - đã xong
 * @param total - tổng
 * @returns "x/N" hoặc rỗng khi chưa biết
 */
export function progressLabel(done, total) {
  if (!Number.isFinite(total) || total <= 0) {
    return "";
  }

  return `${done}/${total}`;
}

/** Cỡ cửa sổ ChatGPT gọn (vừa đủ khung chat + ảnh). */
export const CHAT_WINDOW_SIZE = { width: 440, height: 660 };
/** Khoảng cách tới mép phải và mép trên cửa sổ Chrome đang dùng (chừa thanh tab/địa chỉ). */
export const CHAT_WINDOW_MARGIN = { right: 16, top: 96 };
/** Vị trí khi không đọc được cửa sổ Chrome đang dùng. */
export const CHAT_WINDOW_FALLBACK_LEFT = 40;

/**
 * Vị trí cửa sổ ChatGPT gọn: sát góc phải trên của cửa sổ Chrome đang dùng để không che trang Studio ở giữa.
 * @param anchor - { left, top, width, height } của cửa sổ Chrome đang dùng, hoặc null
 * @returns { left, top, width, height } cho chrome.windows.create
 */
export function chatWindowBounds(anchor) {
  const { width, height } = CHAT_WINDOW_SIZE;
  if (!anchor) {
    return { left: CHAT_WINDOW_FALLBACK_LEFT, top: CHAT_WINDOW_MARGIN.top, width, height };
  }

  const rightAligned = anchor.left + anchor.width - width - CHAT_WINDOW_MARGIN.right;
  const left = Math.max(anchor.left, rightAligned);
  const top = anchor.top + CHAT_WINDOW_MARGIN.top;

  return { left, top, width, height };
}

/** Thứ tự web AI viết truyện: Gemini trước, ChatGPT dự phòng. */
export const WRITE_SITES = ["gemini", "chatgpt"];

/** Nhãn hiển thị của web AI viết truyện. */
const SITE_LABELS = { gemini: "Gemini", chatgpt: "ChatGPT" };

/** Số từ tối thiểu của một hồi (khớp WEB_PART_MIN_WORDS của Studio); JSON ngắn hơn là khung mẫu vọng lại từ prompt. */
export const STORY_MIN_WORDS = 300;

/** Số ký tự tối thiểu để một chuỗi có thể là hồi truyện (chặn sớm trước khi đếm từ). */
export const STORY_MIN_CHARS = 1500;

/** Giữ JSON đứng yên bấy lâu (ms, thời gian thực) và web hết Dừng thì coi là viết xong. */
export const STORY_STABLE_MS = 8_000;

/** JSON đứng yên bấy lâu thì nhận dù nút Dừng vẫn còn (selector nút Dừng có thể khớp nhầm). */
export const STORY_FORCE_MS = 30_000;

/** Báo hết lượt đứng yên bấy lâu (ms) mới coi là thật. */
export const LIMIT_NOTICE_MS = 9_000;

/** Trả lời chữ thường không JSON đứng yên bấy lâu (ms) thì trả về cho Studio từ chối. */
export const PLAIN_ANSWER_MS = 90_000;

/** Mẫu câu web báo hết lượt viết (ngoài các mẫu hết hạn mức tạo ảnh). */
const WRITE_LIMIT_PATTERN = /rate limit|quota|usage limit|reached your|limit reached|hết lượt|try again later/i;

/** Chỗ bắt đầu một đối tượng JSON truyện: dấu { rồi khoá title, content hoặc story. */
const STORY_JSON_START = /\{\s*"(?:title|content|story)"\s*:/g;

/** Ký tự điều khiển thô trong chuỗi JSON (web hay xuống dòng thật) và dạng thoát tương ứng. */
const CONTROL_ESCAPES = { "\n": "\\n", "\r": "\\r", "\t": "\\t" };

/**
 * Hiểu trả lời của /api/web-writer/next: cùng khuôn với /api/web-artist/next (có việc, hết việc, lỗi); 404 là Studio cũ chưa có API viết nên coi như hết việc.
 * @param status - mã HTTP
 * @param replyBody - JSON trả về
 * @returns { kind: "job", job } | { kind: "idle" } | { kind: "error", message }
 */
export function interpretWriteNextReply(status, replyBody) {
  const isMissingEndpoint = status === HTTP_NOT_FOUND;

  return isMissingEndpoint ? { kind: "idle" } : interpretNextReply(status, replyBody);
}

/**
 * Có cần hỏi tiếp việc vẽ không: chỉ khi việc viết không có việc (một việc tại một thời điểm, viết đi trước vẽ).
 * @param writeReply - kết quả interpretWriteNextReply
 * @returns true nếu phải hỏi /api/web-artist/next
 */
export function needsImageReply(writeReply) {
  return writeReply.kind !== "job";
}

/**
 * Chọn việc kế tiếp từ hai trả lời: việc viết trước, rồi việc vẽ. Lỗi của việc viết không chặn việc vẽ và không tính là lỗi vòng
 * (chỉ lỗi của việc vẽ, hoặc cả hai cùng lỗi, mới báo lỗi).
 * @param writeReply - kết quả interpretWriteNextReply
 * @param imageReply - kết quả interpretNextReply của việc vẽ, null khi chưa cần hỏi
 * @returns { kind: "write"|"image", job } | { kind: "error", message } | { kind: "wait", ms } | { kind: "idle" } (hai loại sau kèm `warning` khi việc viết lỗi, để popup hiện)
 */
export function routeWork(writeReply, imageReply) {
  if (writeReply.kind === "job") {
    return { kind: "write", job: writeReply.job };
  }

  const image = imageReply ?? { kind: "idle" };
  if (image.kind === "job") {
    return { kind: "image", job: image.job };
  }

  if (image.kind === "error") {
    return image;
  }

  const outcome = image.kind === "wait" ? image : { kind: "idle" };

  return writeReply.kind === "error" ? { ...outcome, warning: writeReply.message } : outcome;
}

/**
 * Phần trạng thái ghi khi bắt đầu chạy. Người bấm Bắt đầu xoá mốc tạm ngưng viết; tự khởi động theo alarm thì giữ mốc.
 * @param input - { isManual }: có phải người bấm không
 * @returns phần trạng thái cần ghi
 */
export function startPatch({ isManual }) {
  const base = { status: "running", failures: 0, lastError: "", stoppedByUser: false };

  return isManual ? { ...base, writePausedUntil: 0 } : base;
}

/** Thời gian tạm ngưng việc viết khi mọi web hết lượt (mốc thử lại), ms. */
export const WRITE_PAUSE_MS = 60 * 60_000;

/** Số lỗi viết liên tiếp thì dừng vòng lặp. */
export const MAX_WRITE_FAILURES = 3;

/** Chờ trước khi gửi lại hồi khi Studio lỗi, ms. */
export const STUDIO_RETRY_MS = 60_000;

/**
 * Việc viết đang tạm ngưng (mọi web hết lượt) tới mốc thử lại chưa.
 * @param state - trạng thái extension
 * @param now - Date.now()
 * @returns true nếu chưa tới mốc thử lại
 */
export function isWritePaused(state, now) {
  return Number(state.writePausedUntil ?? 0) > now;
}

/**
 * Có hỏi Studio việc viết không: công tắc bật và không đang tạm ngưng.
 * @param input - { writeEnabled, writePausedUntil }
 * @param now - Date.now()
 * @returns true nếu hỏi /api/web-writer/next
 */
export function shouldAskWrite(input, now) {
  return Boolean(input.writeEnabled) && !isWritePaused(input, now);
}

/**
 * Cập nhật trạng thái sau một lượt viết. Hết lượt trên mọi web chỉ tạm ngưng việc viết, việc vẽ vẫn chạy.
 * @param input - { outcome, state, now }: kết quả writeStory/resumeWrite, trạng thái hiện tại, Date.now()
 * @returns { patch, stopMessage, retryAfterMs } — stopMessage khác null thì dừng vòng; retryAfterMs > 0 thì chờ rồi gửi lại
 */
export function planAfterWriteOutcome({ outcome, state, now }) {
  const cleared = { work: null, write: null };
  if (outcome.ok) {
    return { patch: { ...cleared, failures: 0, lastError: "", storiesDone: Number(state.storiesDone) + 1 }, stopMessage: null, retryAfterMs: 0 };
  }

  if (outcome.stopped) {
    return { patch: cleared, stopMessage: null, retryAfterMs: 0 };
  }

  if (outcome.abandoned) {
    return { patch: { ...cleared, lastError: `Bỏ chương: ${outcome.message}` }, stopMessage: null, retryAfterMs: 0 };
  }

  if (outcome.kind === "limit") {
    const lastError = `Hết lượt viết trên mọi web, thử lại sau: ${outcome.message}`;

    return { patch: { ...cleared, writePausedUntil: now + WRITE_PAUSE_MS, lastError }, stopMessage: null, retryAfterMs: 0 };
  }

  if (outcome.kind === "studio") {
    const lastError = `${outcome.message} — giữ hồi đã viết, gửi lại sau`;

    return { patch: { lastError }, stopMessage: null, retryAfterMs: STUDIO_RETRY_MS };
  }

  const failures = Number(state.failures) + 1;
  const stopMessage = failures >= MAX_WRITE_FAILURES ? `Dừng sau ${failures} lỗi liên tiếp: ${outcome.message}` : null;

  return { patch: { ...cleared, failures, lastError: outcome.message }, stopMessage, retryAfterMs: 0 };
}

/**
 * Quét một đối tượng JSON bắt đầu tại `start`, biết bỏ qua ngoặc trong chuỗi; xuống dòng thô trong chuỗi được thoát để JSON.parse nhận.
 * @param text - chữ trang
 * @param start - vị trí dấu { đầu
 * @returns chuỗi JSON đã chuẩn hoá, hoặc null khi chưa đóng ngoặc
 */
export function scanJsonObject(text, start) {
  let depth = 0;
  let inString = false;
  let isEscaped = false;
  let built = "";
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    const isControl = inString && char in CONTROL_ESCAPES;
    built += isControl ? CONTROL_ESCAPES[char] : char;
    if (isEscaped) {
      isEscaped = false;
    } else if (inString && char === "\\") {
      isEscaped = true;
    } else if (char === '"') {
      inString = !inString;
    } else if (!inString && char === "{") {
      depth += 1;
    } else if (!inString && char === "}") {
      depth -= 1;
      if (depth === 0) {
        return built;
      }
    }
  }

  return null;
}

/**
 * Chuỗi JSON có phải một hồi truyện đủ dài không.
 * @param json - chuỗi JSON đã cân ngoặc
 * @returns true nếu có content/story đủ STORY_MIN_WORDS từ
 */
function isStoryPart(json) {
  if (json.length < STORY_MIN_CHARS) {
    return false;
  }

  try {
    const parsed = JSON.parse(json);
    const body = String(parsed.content ?? parsed.story ?? "");
    const words = body.split(/\s+/).filter(Boolean).length;

    return words >= STORY_MIN_WORDS;
  } catch {
    return false;
  }
}

/**
 * Mọi JSON hồi truyện hoàn chỉnh trong chữ trang, theo thứ tự xuất hiện.
 * @param text - chữ trang
 * @returns danh sách chuỗi JSON
 */
function storyJsonsIn(text) {
  const starts = [...String(text ?? "").matchAll(STORY_JSON_START)].map((match) => match.index);
  const scanned = starts.map((start) => scanJsonObject(text, start));

  return scanned.filter((json) => json !== null && isStoryPart(json));
}

/**
 * JSON hồi truyện MỚI sau khi gửi prompt: bỏ JSON đã có trong snapshot (hồi cũ cùng khung chat) và khung mẫu ngắn do prompt vọng lại.
 * Không dựa khung câu trả lời hay vai assistant (trang thật có thể không có).
 * @param baseline - chữ trang trước khi gửi
 * @param current - chữ trang hiện tại
 * @returns chuỗi JSON của hồi mới nhất, hoặc null khi chưa có hồi đủ dài
 */
export function newStoryJson(baseline, current) {
  const known = new Set(storyJsonsIn(baseline));
  const fresh = storyJsonsIn(current).filter((json) => !known.has(json));

  return fresh.at(-1) ?? null;
}

/**
 * Phán quyết lượt viết theo những gì đang thấy trên trang.
 * @param observation - { json, tail, stableMs, isBusy }: JSON mới (hoặc null), đuôi chữ, thời gian thực đã đứng yên, web còn đang viết
 * @returns "json" (xong) | "limit" (hết lượt) | "plain" (trả chữ thường không JSON) | "wait"
 */
export function writeVerdict({ json, tail, stableMs, isBusy }) {
  if (json) {
    const isSettled = stableMs >= STORY_STABLE_MS && !isBusy;
    const isForced = stableMs >= STORY_FORCE_MS;

    return isSettled || isForced ? "json" : "wait";
  }

  const text = String(tail ?? "");
  const isLimitNotice = !isBusy && stableMs >= LIMIT_NOTICE_MS && (WRITE_LIMIT_PATTERN.test(text) || classifyReplyText(text) === "limit");
  if (isLimitNotice) {
    return "limit";
  }

  const isPlainAnswer = text.trim().length > 0 && stableMs >= PLAIN_ANSWER_MS;

  return isPlainAnswer ? "plain" : "wait";
}

/**
 * Hiểu trả lời của /api/web-writer/result.
 * @param status - mã HTTP
 * @param replyBody - JSON trả về
 * @returns { kind: "continue", prompt, words } | { kind: "done", words } | { kind: "abandoned", message } | { kind: "rejected", message } | { kind: "retry", message }
 */
export function interpretWriteResult(status, replyBody) {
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
    return { kind: "done", words: replyBody.words };
  }

  const prompt = String(replyBody?.prompt ?? "");

  return prompt ? { kind: "continue", prompt, words: replyBody.words } : { kind: "rejected", message: "Studio không giao prompt hồi kế" };
}

/**
 * Làm gì sau khi một web viết hỏng.
 * @param failure - { siteIndex, kind, priorKinds }: web vừa hỏng, loại hỏng ("limit" | "failed" | "abandoned"), loại hỏng của các web trước
 * @returns { action: "switch", siteIndex } | { action: "give-up" } | { action: "stop-limit" } | { action: "abandon" }
 */
export function planAfterWriteFailure({ siteIndex, kind, priorKinds }) {
  if (kind === "abandoned") {
    return { action: "abandon" };
  }

  const nextIndex = siteIndex + 1;
  if (nextIndex < WRITE_SITES.length) {
    return { action: "switch", siteIndex: nextIndex };
  }

  const isEveryLimit = [...priorKinds, kind].every((each) => each === "limit");

  return isEveryLimit ? { action: "stop-limit" } : { action: "give-up" };
}

/**
 * Loại việc dở lưu trong storage; bản ghi cũ của bản chỉ vẽ không có `kind` nên là việc vẽ.
 * @param active - việc dở hoặc null
 * @returns "none" | "draw" | "write"
 */
export function activeKindOf(active) {
  if (!active) {
    return "none";
  }

  if (active.kind === "text") {
    return "text";
  }

  return active.kind === "write" ? "write" : "draw";
}

/**
 * Các dòng tiến độ của popup.
 * @param state - trạng thái extension
 * @returns { imageLine, writeLine, doneLine, errorLine } (dòng rỗng khi không có gì để hiện)
 */
export function summarizeProgress(state) {
  const imageLine = Number(state.total) > 0 ? `Ảnh: ${state.done}/${state.total}` : "";
  const doneLine = Number(state.storiesDone) > 0 ? `Đã viết xong ${state.storiesDone} truyện` : "";

  const writeLine = writeLineOf(state.write) || textLineOf(state.text);

  return { imageLine, writeLine, doneLine, errorLine: state.lastError ?? "" };
}

/**
 * Dòng "đang viết" của popup.
 * @param write - { chapterId, title, part, site, words } hoặc null
 * @returns dòng chữ, rỗng khi không đang viết
 */
function writeLineOf(write) {
  if (!write) {
    return "";
  }

  const subject = write.title || `chương ${write.chapterId}`;
  const site = SITE_LABELS[write.site] ?? write.site;
  const words = Number(write.words) > 0 ? `, ${write.words} từ` : "";

  return `Đang viết: ${subject} — hồi ${write.part} trên ${site}${words}`;
}

/**
 * Chữ trên huy hiệu: hồi đang viết ("H3"), tiến độ vẽ ("x/N"), hoặc rỗng.
 * @param state - trạng thái extension
 * @returns chuỗi ngắn
 */
export function badgeLabelFor(state) {
  if (state.status !== "running") {
    return "";
  }

  if (state.work === "write") {
    const part = state.write?.part ?? 1;

    return `H${part}`;
  }

  if (state.work === "text") {
    const step = state.text?.step ?? 1;

    return `C${step}`;
  }

  return state.work === "image" ? progressLabel(state.done, state.total) : "";
}

/** Tuỳ chọn mặc định của extension; trang tuỳ chọn và service worker cùng đọc từ đây. */
export const SETTINGS_DEFAULTS = {
  studioUrl: "https://bistudio.vercel.app",
  geminiUrl: "https://gemini.google.com/app",
  geminiModel: "neon medium",
  chatgptUrl: "",
  writeEnabled: true,
};

/** Trang chủ ChatGPT, dùng khi chủ kênh không đặt link Project. */
export const CHATGPT_HOME_URL = "https://chatgpt.com/";

/**
 * Địa chỉ mở web AI để viết theo tuỳ chọn.
 * @param site - "gemini" | "chatgpt"
 * @param settings - tuỳ chọn đã lưu
 * @returns URL
 */
export function writeSiteUrl(site, settings) {
  if (site === "gemini") {
    return settings.geminiUrl || SETTINGS_DEFAULTS.geminiUrl;
  }

  return settings.chatgptUrl || CHATGPT_HOME_URL;
}

/**
 * Dòng "đang làm chữ" của popup.
 * @param text - { title, step } hoặc null
 * @returns dòng chữ, rỗng khi không làm
 */
function textLineOf(text) {
  return text ? `Đang làm tiêu đề, mô tả: ${text.title} — lượt ${text.step} trên ChatGPT` : "";
}
