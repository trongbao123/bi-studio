/**
 * Phần dùng chung của các content script (chatgpt.js, gemini.js): chờ phần tử, gõ prompt, gửi, giữ service worker sống,
 * và giữ kết quả lượt chạy theo token để background hỏi bằng "status". Nạp trước chatgpt.js / gemini.js.
 * Không dựa khung câu trả lời hay vai assistant: kết quả nhận ra bằng "chữ/ảnh mới sau snapshot" (trang thật 20/12/2026 không có article hay vai assistant).
 */

/** Chu kỳ hỏi lại trang khi chờ kết quả. */
const POLL_MS = 1500;

/** Hạn chờ ô soạn xuất hiện. */
const WAIT_COMPOSER_MS = 30_000;

/** Hạn chờ nút gửi sáng lên. */
const WAIT_SEND_MS = 10_000;

/** Hạn chờ web viết xong một hồi truyện. */
const WAIT_STORY_MS = 30 * 60_000;

/** Nhịp gửi qua port để Chrome không tắt service worker (ngưỡng rảnh 30 giây). */
const HEARTBEAT_MS = 20_000;

/** Tên port giữ service worker sống (khớp core.js). */
const KEEPALIVE_PORT = "web-artist-keepalive";

/** Dạng nút "Tiếp tục tạo" của ChatGPT khi trả lời bị cắt giữa chừng. */
const CONTINUE_LABEL_PATTERN = /continue generating|tiếp tục tạo|tiếp tục viết/i;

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

/**
 * Phần tử đầu tiên khớp selector (có thể là danh sách phương án cách nhau bằng dấu phẩy).
 * @param selector - selector
 * @returns phần tử hoặc null
 */
function firstMatch(selector) {
  return document.querySelector(selector);
}

/**
 * Gõ chữ vào ô soạn: textarea bằng setter gốc (để React nhận), ô contenteditable (ProseMirror, Quill) bằng lệnh soạn thảo.
 * @param composerSelector - selector ô soạn (nhiều phương án)
 * @param text - nội dung
 * @returns true nếu ô đã chứa chữ
 */
function typeIntoComposer(composerSelector, text) {
  const composer = firstMatch(composerSelector);
  if (!composer) {
    return false;
  }

  composer.focus();
  if (composer instanceof HTMLTextAreaElement) {
    const nativeSetter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    nativeSetter.call(composer, text);
    composer.dispatchEvent(new Event("input", { bubbles: true }));

    return composer.value.trim().length > 0;
  }

  document.execCommand("selectAll", false);
  document.execCommand("delete", false);
  document.execCommand("insertText", false, text);

  return composer.textContent.trim().length > 0;
}

/**
 * Bấm gửi; không thấy nút (hoặc nút không sáng) thì gửi bằng Enter.
 * @param sendSelector - selector nút gửi (nhiều phương án)
 * @param composerSelector - selector ô soạn, để gửi Enter khi không có nút
 */
async function submitComposer(sendSelector, composerSelector) {
  const button = await waitFor(() => {
    const candidate = firstMatch(sendSelector);

    return candidate && !candidate.disabled ? candidate : null;
  }, WAIT_SEND_MS);
  if (button) {
    button.click();

    return;
  }

  const composer = firstMatch(composerSelector);
  composer?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true }));
}

/** Chữ đang hiện trong vùng chat (main hoặc cả trang), để tách phần chữ web trả lời sau khi gửi. */
function pageText() {
  const area = document.querySelector("main") ?? document.body;

  return area?.innerText ?? "";
}

/** Bấm "Tiếp tục tạo" của ChatGPT nếu nút đang hiện. */
function clickContinueGenerating() {
  const continueButton = [...document.querySelectorAll("button")].find((button) => CONTINUE_LABEL_PATTERN.test(button.innerText ?? ""));
  continueButton?.click();
}

/**
 * Viết một hồi truyện trên trang web AI hiện tại: gõ prompt, gửi, chờ JSON truyện MỚI hiện ra và đứng yên (thời gian thực).
 * @param job - { prompt }
 * @param site - { name, composer, send, busy, onTick?, beforeSend? }: selector của web AI, mỗi mục nhiều phương án
 * @returns { ok: true, answer } | { ok: false, kind, message }
 */
async function writeOnPage(job, site) {
  const lib = await loadLib();
  const composerReady = await waitFor(() => firstMatch(site.composer), WAIT_COMPOSER_MS);
  if (!composerReady) {
    return { ok: false, kind: "failed", message: `Không thấy ô chat của ${site.name} (chưa đăng nhập hoặc DOM đổi)` };
  }

  await site.beforeSend?.();

  const baseline = pageText();

  if (!typeIntoComposer(site.composer, job.prompt)) {
    return { ok: false, kind: "failed", message: `Không dán được prompt vào ô chat của ${site.name}` };
  }

  await submitComposer(site.send, site.composer);

  return waitForStory({ baseline, site, lib });
}

/**
 * Chờ kết quả hồi truyện: JSON mới đứng yên, hoặc báo hết lượt, hoặc trả chữ thường (để Studio từ chối).
 * @param waiting - { baseline, site, lib }: chữ trang trước khi gửi, cấu hình web AI, hàm thuần
 * @returns { ok: true, answer } | { ok: false, kind, message }
 */
async function waitForStory({ baseline, site, lib }) {
  const deadline = Date.now() + WAIT_STORY_MS;
  let tracker = null;
  while (Date.now() < deadline) {
    await sleep(POLL_MS);
    site.onTick?.();
    const current = pageText();
    const now = Date.now();
    const json = lib.newStoryJson(baseline, current);
    const tail = lib.newReplyText(baseline, current);
    const observed = json ? `json:${json.length}` : `tail:${tail}`;
    tracker = lib.trackStable(tracker, observed, now);
    const isBusy = Boolean(firstMatch(site.busy));
    const verdict = lib.writeVerdict({ json, tail, stableMs: now - tracker.since, isBusy });
    if (verdict === "json") {
      return { ok: true, answer: json };
    }

    if (verdict === "limit") {
      const notice = tail.trim().slice(-300);

      return { ok: false, kind: "limit", message: notice };
    }

    if (verdict === "plain") {
      return { ok: true, answer: tail };
    }
  }

  return { ok: false, kind: "failed", message: `Hết hạn chờ ${site.name} viết (30 phút)` };
}

/** Lượt chạy hiện tại: kết quả nằm ở đây tới khi background lấy (worker bị tắt giữa chừng vẫn lấy được khi dậy lại). */
let currentRun = null;

/**
 * Giữ service worker sống trong lúc chạy: port lâu dài, gửi nhịp mỗi HEARTBEAT_MS, tự nối lại khi worker bị tắt.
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
      console.warn("BI Studio Web: không gửi được nhịp giữ worker", error);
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
 * Chạy một việc nền: giữ kết quả trong currentRun cho background lấy bằng "status".
 * @param handler - hàm nhận job, trả outcome
 * @param message - { token, job }
 */
async function runInBackground(handler, message) {
  const stopKeepAlive = startKeepAlive();
  try {
    const outcome = await handler(message.job).catch((error) => ({ ok: false, kind: "failed", message: String(error?.message ?? error) }));
    currentRun = { token: message.token, outcome };
  } finally {
    stopKeepAlive();
  }
}

/**
 * Đăng ký các lệnh content script nhận từ background: ping, status, ack và mỗi loại việc trong `handlers` ("draw", "write").
 * @param handlers - { [loạiViệc]: (job) => Promise<outcome> }
 */
function registerRunHandlers(handlers) {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "ping") {
      sendResponse({ ok: true });

      return false;
    }

    if (message?.type === "status") {
      loadLib().then((lib) => sendResponse(lib.runStatusFor(currentRun, message.token)));

      return true;
    }

    if (message?.type === "ack") {
      loadLib().then((lib) => {
        currentRun = lib.settleRun(currentRun, message.token);
        sendResponse({ ok: true });
      });

      return true;
    }

    const handler = handlers[message?.type];
    if (!handler) {
      return false;
    }

    if (currentRun && !currentRun.outcome) {
      sendResponse({ ok: false, busy: true });

      return false;
    }

    currentRun = { token: message.token, outcome: null };
    sendResponse({ ok: true });
    runInBackground(handler, message).catch((error) => console.warn("BI Studio Web: lượt chạy lỗi", error));

    return false;
  });
}
