/**
 * Content script trên chatgpt.com: dán prompt, gửi, chờ ảnh, đổi JPEG, báo kết quả về background.
 * Toàn bộ selector DOM chatgpt.com nằm trong SELECTORS dưới đây.
 */

/**
 * Selector DOM chatgpt.com — khảo sát 2026-12-20 theo cấu trúc đã biết, CHƯA kiểm trên trang thật.
 * ChatGPT đổi DOM thì chỉ sửa chỗ này.
 */
const SELECTORS = {
  composer: "#prompt-textarea",
  sendButton: '[data-testid="send-button"]',
  stopButton: '[data-testid="stop-button"]',
  turn: 'article[data-testid^="conversation-turn"]',
  assistantMessage: '[data-message-author-role="assistant"]',
  turnImage: "img",
};

const POLL_MS = 1500;
const WAIT_COMPOSER_MS = 30_000;
const WAIT_SEND_MS = 10_000;
const WAIT_IMAGE_MS = 6 * 60_000;
/** Ảnh phải giữ nguyên ngần này ms (thời gian thực) mới coi là ổn định; trang ẩn bị bóp timer thì đếm lượt poll sẽ sai. */
const STABLE_MS = 4_500;
/** Chỉ có chữ, không ảnh, không đang tạo, kéo dài ngần này ms thì coi là ChatGPT từ chối. */
const TEXT_ONLY_MS = 9_000;
/** Nhịp gửi qua port để Chrome không tắt service worker (ngưỡng rảnh 30 giây). */
const HEARTBEAT_MS = 20_000;
/** Tên port giữ service worker sống (khớp background.js). */
const KEEPALIVE_PORT = "web-artist-keepalive";
const JPEG_STEPS = [{ quality: 0.92, scale: 1 }, { quality: 0.85, scale: 1 }, { quality: 0.8, scale: 0.75 }];
const MAX_UPLOAD_BYTES = 4_000_000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Nạp lib.mjs (hàm thuần) vào content script. */
let libPromise = null;
function loadLib() {
  if (!libPromise) {
    libPromise = import(chrome.runtime.getURL("lib.mjs"));
  }

  return libPromise;
}

/**
 * Chờ tới khi điều kiện trả giá trị thật hoặc hết hạn.
 * @param probe - hàm kiểm
 * @param timeoutMs - hạn chờ
 * @returns giá trị thật hoặc null khi hết hạn
 */
async function waitFor(probe, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = probe();
    if (found) {
      return found;
    }

    await sleep(500);
  }

  return null;
}

/** Các lượt trả lời của assistant, theo thứ tự trên trang. */
function assistantTurns() {
  const turns = [...document.querySelectorAll(SELECTORS.turn)];

  return turns.filter((turn) => turn.querySelector(SELECTORS.assistantMessage));
}

/**
 * Dán prompt vào ô chat (ProseMirror contenteditable).
 * @param text - nội dung
 * @returns true nếu ô đã chứa chữ
 */
function typePrompt(text) {
  const composer = document.querySelector(SELECTORS.composer);
  if (!composer) {
    return false;
  }

  composer.focus();
  document.execCommand("selectAll", false);
  document.execCommand("delete", false);
  document.execCommand("insertText", false, text);

  return composer.textContent.trim().length > 0;
}

/** Bấm gửi; không thấy nút thì gửi bằng Enter. */
async function submitPrompt() {
  const button = await waitFor(() => {
    const candidate = document.querySelector(SELECTORS.sendButton);

    return candidate && !candidate.disabled ? candidate : null;
  }, WAIT_SEND_MS);
  if (button) {
    button.click();

    return;
  }

  const composer = document.querySelector(SELECTORS.composer);
  composer?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true }));
}

function describeImage(image) {
  const src = image.currentSrc || image.src;

  return { src, width: image.naturalWidth, height: image.naturalHeight };
}

/** Ảnh đã tải xong trong lượt trả lời, kèm kích thước gốc. */
function loadedImages(turn) {
  const images = [...turn.querySelectorAll(SELECTORS.turnImage)];

  const loaded = images.filter((image) => image.complete && image.naturalWidth > 0);
  const described = loaded.map(describeImage);

  return described;
}

/**
 * Chờ lượt trả lời MỚI có ảnh ổn định, hoặc câu báo hạn mức/từ chối.
 * @param previousTurns - số lượt assistant trước khi gửi
 * @param lib - hàm thuần
 * @returns { image } | { problem: { kind, message } }
 */
async function waitForResult(previousTurns, lib) {
  const deadline = Date.now() + WAIT_IMAGE_MS;
  let imageTracker = null;
  let textOnlyTracker = null;
  while (Date.now() < deadline) {
    await sleep(POLL_MS);
    const turns = assistantTurns();
    const latest = turns.length > previousTurns ? turns[turns.length - 1] : null;
    if (!latest) {
      continue;
    }

    const text = latest.textContent ?? "";
    const verdict = lib.classifyReplyText(text);
    const picked = lib.pickLargestImage(loadedImages(latest));
    const isGenerating = Boolean(document.querySelector(SELECTORS.stopButton));

    if (verdict === "limit" && !picked) {
      const limitMessage = text.slice(0, 300);

      return { problem: { kind: "limit", message: limitMessage } };
    }

    const now = Date.now();
    if (picked && !isGenerating) {
      textOnlyTracker = null;
      imageTracker = lib.trackStable(imageTracker, `${picked.src}|${picked.width}x${picked.height}`, now);
      if (lib.hasHeldFor(imageTracker, now, STABLE_MS)) {
        return { image: picked };
      }

      continue;
    }

    imageTracker = null;
    textOnlyTracker = !picked && !isGenerating ? lib.trackStable(textOnlyTracker, "text-only", now) : null;
    if (lib.hasHeldFor(textOnlyTracker, now, TEXT_ONLY_MS)) {
      const kind = verdict === "limit" ? "limit" : "failed";
      const message = text.trim().slice(0, 300) || "ChatGPT trả lời nhưng không có ảnh";

      return { problem: { kind, message } };
    }
  }

  return { problem: { kind: "failed", message: "Hết hạn chờ ảnh (6 phút)" } };
}

/** Đổi chuỗi byte sang base64 theo khúc để khỏi tràn stack. */
function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }

  return btoa(binary);
}

function base64ToBlob(base64, type) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return new Blob([bytes], { type });
}

/**
 * Tải blob ảnh: fetch trong trang, hỏng (CORS) thì nhờ background tải bằng host_permissions.
 * @param src - URL ảnh
 * @returns Blob
 */
async function fetchImageBlob(src) {
  try {
    const imageReply = await fetch(src, { credentials: "include" });
    if (imageReply.ok) {
      return await imageReply.blob();
    }
  } catch (error) {
    console.warn("Web Artist: fetch trong trang lỗi, thử qua background", error);
  }

  const proxied = await chrome.runtime.sendMessage({ type: "fetchImage", url: src });
  if (!proxied?.ok) {
    throw new Error(proxied?.error ?? "không tải được ảnh");
  }

  return base64ToBlob(proxied.base64, proxied.mime);
}

/**
 * Đổi blob sang JPEG, giảm chất lượng/kích thước tới khi ≤ MAX_UPLOAD_BYTES.
 * @param blob - ảnh gốc
 * @returns bytes JPEG
 */
async function toJpegBytes(blob) {
  const bitmap = await createImageBitmap(blob);
  let bytes = null;
  for (const step of JPEG_STEPS) {
    const width = Math.round(bitmap.width * step.scale);
    const height = Math.round(bitmap.height * step.scale);
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, width, height);
    const jpeg = await canvas.convertToBlob({ type: "image/jpeg", quality: step.quality });
    bytes = new Uint8Array(await jpeg.arrayBuffer());
    if (bytes.length <= MAX_UPLOAD_BYTES) {
      break;
    }
  }
  bitmap.close();

  return bytes;
}

/**
 * Chạy một lượt vẽ và trả kết quả.
 * @param job - { prompt, width, height }
 * @returns { ok: true, base64 } | { ok: false, kind, message }
 */
async function drawOnce(job) {
  const lib = await loadLib();
  const composerReady = await waitFor(() => document.querySelector(SELECTORS.composer), WAIT_COMPOSER_MS);
  if (!composerReady) {
    return { ok: false, kind: "failed", message: "Không thấy ô chat (chưa đăng nhập chatgpt.com hoặc DOM đổi)" };
  }

  const previousTurns = assistantTurns().length;
  const drawPrompt = lib.buildDrawPrompt(job);
  if (!typePrompt(drawPrompt)) {
    return { ok: false, kind: "failed", message: "Không dán được prompt vào ô chat" };
  }

  await submitPrompt();
  const result = await waitForResult(previousTurns, lib);
  if (result.problem) {
    return { ok: false, ...result.problem };
  }

  const blob = await fetchImageBlob(result.image.src);
  const bytes = await toJpegBytes(blob);

  return { ok: true, base64: bytesToBase64(bytes) };
}

/** Lượt vẽ hiện tại: kết quả nằm ở đây tới khi background lấy (worker bị tắt giữa chừng vẫn lấy được khi dậy lại). */
let currentRun = null;

/**
 * Giữ service worker sống trong lúc vẽ: port lâu dài, gửi nhịp mỗi HEARTBEAT_MS, tự nối lại khi worker bị tắt.
 * @returns hàm dừng nhịp
 */
function startKeepAlive() {
  let port = null;
  const beat = () => {
    try {
      if (!port) {
        port = chrome.runtime.connect({ name: KEEPALIVE_PORT });
        port.onDisconnect.addListener(() => {
          port = null;
        });
      }

      port.postMessage({ type: "heartbeat", at: Date.now() });
    } catch (error) {
      port = null;
      console.warn("Web Artist: không gửi được nhịp giữ worker", error);
    }
  };
  beat();
  const timer = setInterval(beat, HEARTBEAT_MS);

  return () => {
    clearInterval(timer);
    port?.disconnect();
  };
}

/**
 * Chạy lượt vẽ nền: giữ kết quả trong currentRun cho background lấy bằng "status".
 * @param job - mục cần vẽ
 * @param token - mã lượt vẽ
 */
async function runDraw(job, token) {
  const stopKeepAlive = startKeepAlive();
  try {
    const outcome = await drawOnce(job).catch((error) => ({ ok: false, kind: "failed", message: String(error?.message ?? error) }));
    currentRun = { token, outcome };
  } finally {
    stopKeepAlive();
  }
}

/**
 * Trả lời background hỏi kết quả lượt vẽ.
 * @param token - mã lượt vẽ background đang chờ
 * @returns { state: "running" } | { state: "done", outcome } | { state: "none" }
 */
function statusFor(token) {
  if (!currentRun || currentRun.token !== token) {
    return { state: "none" };
  }

  if (!currentRun.outcome) {
    return { state: "running" };
  }

  const reply = { state: "done", outcome: currentRun.outcome };

  currentRun = null;

  return reply;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "ping") {
    sendResponse({ ok: true });

    return false;
  }

  if (message?.type === "status") {
    sendResponse(statusFor(message.token));

    return false;
  }

  if (message?.type !== "draw") {
    return false;
  }

  if (currentRun && !currentRun.outcome) {
    sendResponse({ ok: false, busy: true });

    return false;
  }

  currentRun = { token: message.token, outcome: null };
  sendResponse({ ok: true });
  runDraw(message.job, message.token).catch((error) => console.warn("Web Artist: lượt vẽ lỗi", error));

  return false;
});
