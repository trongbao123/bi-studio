import { NETWORK_ERROR_STATUS, chatWindowBounds, clampMessage, interpretNextReply, isAllowedImageHost, nextErrorStreakAfter, isTransientStatus, planActiveDraw, progressLabel } from "./lib.mjs";

/** Tuỳ chọn mặc định (giữ khớp options.js). */
const DEFAULTS = { studioUrl: "https://bistudio.vercel.app" };

const CHATGPT_HOME = "https://chatgpt.com/";
const STATE_KEY = "webArtistState";
/** Việc đang vẽ dở (videoId, file, tabId, token, bắt đầu lúc nào) — worker mới dậy tiếp tục chờ đúng việc này. */
const ACTIVE_KEY = "webArtistActiveDraw";
/** Tên port giữ worker sống (khớp chatgpt.js). */
const KEEPALIVE_PORT = "web-artist-keepalive";
const TICK_ALARM = "web-artist-tick";
/** Alarm tự hỏi Studio có việc mới khi đang "Hết việc". */
const WATCH_ALARM = "web-artist-watch";
/** Chu kỳ tự hỏi Studio (phút). */
const WATCH_PERIOD_MINUTES = 3;
const MAX_CONSECUTIVE_FAILURES = 3;
const WAIT_TAB_MS = 60_000;
const WAIT_DRAW_MS = 8 * 60_000;
const PING_TRIES = 20;
const POLL_STATUS_MS = 5_000;
const NEXT_ERROR_RETRIES = 3;
const NEXT_ERROR_BACKOFF_MS = 10_000;
/** Số lần đẩy ảnh tối đa khi lỗi mạng/máy chủ trước khi bỏ ảnh. */
const UPLOAD_TRIES = 3;
const UPLOAD_BACKOFF_MS = 5_000;
const SLEEP_CHUNK_MS = 10_000;
const IDLE_STATE = { status: "stopped", done: 0, total: 0, lastError: "", failures: 0, windowId: null, tabId: null };

/** Vòng lặp đang chạy trong worker này (worker bị tắt thì alarm dựng lại). */
let isLooping = false;

/** Số lần liên tiếp /next trả lỗi (lỗi máy chủ không được hiểu là hết việc). */
let nextErrorStreak = 0;

class StopLoop extends Error {}

/** Đợi ms mili giây nhưng gọi API extension mỗi SLEEP_CHUNK_MS để worker không bị tắt; dừng sớm khi người dùng bấm Dừng. */
async function keepAwakeSleep(ms) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, Math.min(SLEEP_CHUNK_MS, deadline - Date.now())));
    if ((await readState()).status !== "running") {
      return;
    }
  }
}

async function readActive() {
  const stored = await chrome.storage.local.get(ACTIVE_KEY);

  return stored[ACTIVE_KEY] ?? null;
}

async function writeActive(active) {
  await chrome.storage.local.set({ [ACTIVE_KEY]: active });
}

async function clearActive() {
  await chrome.storage.local.remove(ACTIVE_KEY);
}

async function readState() {
  const stored = await chrome.storage.local.get(STATE_KEY);

  const saved = stored[STATE_KEY] ?? {};
  const merged = { ...IDLE_STATE, ...saved };

  return merged;
}

async function patchState(patch) {
  const next = { ...(await readState()), ...patch };
  await chrome.storage.local.set({ [STATE_KEY]: next });
  const isRunning = next.status === "running";
  const badgeText = isRunning ? progressLabel(next.done, next.total) : "";
  await chrome.action.setBadgeText({ text: badgeText });

  return next;
}

async function studioOrigin() {
  const settings = await chrome.storage.local.get(DEFAULTS);

  return String(settings.studioUrl || DEFAULTS.studioUrl).replace(/\/+$/, "");
}

/**
 * Gọi Studio bằng cookie phiên sẵn có.
 * @param path - đường dẫn API (có thể kèm query)
 * @param init - { json } hoặc { bytes, contentType }
 * @returns { status, data } — status NETWORK_ERROR_STATUS khi fetch bị reject (lỗi mạng); data null khi thân không phải JSON
 */
async function studioCall(path, init) {
  const origin = await studioOrigin();
  const isBinary = Boolean(init?.bytes);
  const headers = isBinary ? { "Content-Type": init.contentType } : { "Content-Type": "application/json" };
  const body = isBinary ? init.bytes : JSON.stringify(init?.json ?? {});
  const studioReply = await fetch(`${origin}${path}`, { method: "POST", credentials: "include", headers, body }).catch(() => null);
  if (!studioReply) {
    return { status: NETWORK_ERROR_STATUS, data: null };
  }

  if (studioReply.status === 401) {
    throw new StopLoop("Đăng nhập Studio trước");
  }

  const data = await studioReply.json().catch(() => null);

  return { status: studioReply.status, data };
}

async function reportEvent(job, kind, message) {
  const eventBody = { videoId: job.videoId, file: job.file, kind, message: clampMessage(message) };
  await studioCall("/api/web-artist/event", { json: eventBody }).catch((error) => {
    if (error instanceof StopLoop) {
      throw error;
    }

    console.warn("Web Artist: không gửi được event", error);
  });
}

function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }

  return btoa(binary);
}

/**
 * Cửa sổ gọn kiểu ứng dụng (không thanh địa chỉ/tab), đặt góc phải cửa sổ Chrome đang dùng, không giành focus;
 * tái dùng nếu còn, tạo lại nếu bị đóng.
 * Không thu nhỏ cửa sổ: Chrome bóp timer trang ẩn tới ~1 lần/phút; tab đặt autoDiscardable=false để Memory Saver không bỏ.
 */
async function ensureChatTab() {
  const state = await readState();
  if (state.tabId) {
    const tab = await chrome.tabs.get(state.tabId).catch(() => null);
    if (tab) {
      await chrome.tabs.update(tab.id, { autoDiscardable: false });

      return tab.id;
    }
  }

  const anchor = await chrome.windows.getLastFocused({ windowTypes: ["normal"] }).catch(() => null);
  const bounds = chatWindowBounds(anchor);
  const created = await chrome.windows.create({ url: CHATGPT_HOME, type: "popup", focused: false, ...bounds });
  const tabId = created.tabs[0].id;
  await chrome.tabs.update(tabId, { autoDiscardable: false });
  await patchState({ windowId: created.id, tabId });

  return tabId;
}

async function waitTabComplete(tabId) {
  const deadline = Date.now() + WAIT_TAB_MS;
  while (Date.now() < deadline) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === "complete") {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error("Tab chatgpt.com tải quá lâu");
}

/** Mở chat mới và chờ content script sẵn sàng. */
async function openFreshChat(tabId) {
  await chrome.tabs.update(tabId, { url: CHATGPT_HOME });
  await new Promise((resolve) => setTimeout(resolve, 800));
  await waitTabComplete(tabId);
  for (let attempt = 0; attempt < PING_TRIES; attempt += 1) {
    const reply = await chrome.tabs.sendMessage(tabId, { type: "ping" }).catch(() => null);
    if (reply?.ok) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  throw new Error("Không thấy content script trên chatgpt.com (đã đăng nhập chưa?)");
}

/**
 * Chờ kết quả lượt vẽ bằng cách hỏi content script mỗi POLL_STATUS_MS (mỗi lần hỏi là một lời gọi API nên worker không bị tắt).
 * Kết quả nằm ở content script; worker bị tắt giữa chừng thì worker mới tiếp tục hỏi theo việc lưu trong storage.
 * @param active - việc đang vẽ lưu trong storage
 * @returns outcome { ok, base64 } | { ok: false, kind, message }
 */
async function awaitActiveOutcome(active) {
  while (true) {
    const plan = planActiveDraw(active, Date.now(), WAIT_DRAW_MS);
    if (plan.action === "expired") {
      await clearActive();

      return { ok: false, kind: "failed", message: "Hết hạn chờ ảnh (8 phút)" };
    }

    const reply = await chrome.tabs.sendMessage(active.tabId, { type: "status", token: active.token }).catch(() => null);
    if (reply?.state === "done") {
      await clearActive();
      await chrome.tabs.sendMessage(active.tabId, { type: "ack", token: active.token }).catch(() => null);

      return reply.outcome;
    }

    if (reply?.state !== "running") {
      await clearActive();

      return { ok: false, kind: "failed", message: "Tab chatgpt bị tải lại hoặc đóng khi đang vẽ" };
    }

    await new Promise((resolve) => setTimeout(resolve, Math.min(POLL_STATUS_MS, plan.remainingMs)));
  }
}

/**
 * Vẽ một mục trong tab chatgpt: lưu việc đang vẽ vào storage rồi chờ kết quả.
 * @param job - mục từ /next
 * @returns outcome { ok, base64 } | { ok: false, kind, message }
 */
async function drawInTab(job) {
  const tabId = await ensureChatTab();
  await openFreshChat(tabId);
  const token = `${job.videoId}:${job.file}:${Date.now()}`;
  const active = { videoId: job.videoId, file: job.file, token, tabId, startedAt: Date.now(), job };
  await writeActive(active);
  const ack = await chrome.tabs.sendMessage(tabId, { type: "draw", token, job });
  if (!ack?.ok) {
    await clearActive();

    const refusal = ack?.busy ? "Tab chatgpt đang bận" : "Content script từ chối";

    return { ok: false, kind: "failed", message: refusal };
  }

  return awaitActiveOutcome(active);
}

/** Đẩy ảnh JPEG lên Studio, một lần. @returns { ok, done, total } nếu Studio nhận (hoặc đã có ảnh), { ok: false, status, message } nếu không */
async function uploadImageOnce(job, base64) {
  const query = `videoId=${job.videoId}&file=${encodeURIComponent(job.file)}`;
  const { status, data } = await studioCall(`/api/web-artist/image?${query}`, {
    bytes: base64ToBytes(base64),
    contentType: "image/jpeg",
  });
  if (status === 200 || status === 409) {
    return { ok: true, done: data?.done, total: data?.total };
  }

  const detail = data?.error ?? "";
  const reason = status === NETWORK_ERROR_STATUS ? "Không kết nối được Studio (lỗi mạng)" : `Studio từ chối ảnh: HTTP ${status} ${detail}`;

  return { ok: false, status, message: reason.trim() };
}

/** Đẩy ảnh; lỗi mạng/máy chủ thì thử lại có giới hạn trước khi bỏ ảnh (ảnh đã vẽ tốn một lượt ChatGPT). */
async function uploadImage(job, base64) {
  let upload = await uploadImageOnce(job, base64);
  for (let attempt = 1; attempt < UPLOAD_TRIES && !upload.ok && isTransientStatus(upload.status); attempt += 1) {
    await patchState({ lastError: `${upload.message} — thử đẩy ảnh lại` });
    await keepAwakeSleep(UPLOAD_BACKOFF_MS);
    upload = await uploadImageOnce(job, base64);
  }

  return upload;
}

async function stopWith(status, message) {
  const lastError = message ?? "";
  await patchState({ status, lastError });
  await chrome.alarms.clear(TICK_ALARM);
}

async function recordFailure(job, kind, message) {
  await reportEvent(job, kind, message);
  const state = await readState();
  const failures = state.failures + 1;
  await patchState({ failures, lastError: message });
  if (failures >= MAX_CONSECUTIVE_FAILURES) {
    throw new StopLoop(`Dừng sau ${failures} lỗi liên tiếp: ${message}`);
  }
}

/**
 * Hỏi Studio mục kế tiếp.
 * @returns kết quả của interpretNextReply
 */
async function fetchNextReply() {
  const { status, data } = await studioCall("/api/web-artist/next");

  return interpretNextReply(status, data);
}

/**
 * Ghi nhận một trả lời của /next vào đếm lỗi liên tiếp: lỗi máy chủ/mạng cộng thêm một (thử lại có giới hạn), trả lời khác xoá đếm. Không dừng vòng lặp.
 * @param reply - kết quả của interpretNextReply
 */
function trackNextErrorStreak(reply) {
  nextErrorStreak = nextErrorStreakAfter(nextErrorStreak, reply);
}

/**
 * Chờ trước khi hỏi lại /next: lỗi thì lùi nhịp, còn mục bị giữ chỗ thì chờ theo gợi ý của server.
 * @param reply - kết quả của interpretNextReply, kind "error" hoặc "wait"
 */
async function sleepBeforeAsking(reply) {
  if (reply.kind === "error") {
    await patchState({ lastError: `${reply.message} — thử lại` });
    await keepAwakeSleep(NEXT_ERROR_BACKOFF_MS);

    return;
  }

  await patchState({ lastError: "Còn ảnh đang được giữ chỗ — chờ rồi hỏi lại" });
  await keepAwakeSleep(reply.ms);
}

/** Xong việc vẽ: đẩy ảnh hoặc ghi lỗi. @returns true để vòng lặp chạy tiếp */
async function finishItem(job, outcome) {
  if (!outcome.ok && outcome.kind === "limit") {
    await reportEvent(job, "limit", outcome.message);
    throw new StopLoop(`Hết hạn mức ChatGPT: ${outcome.message}`);
  }

  if (!outcome.ok) {
    await recordFailure(job, "failed", outcome.message);

    return true;
  }

  const upload = await uploadImage(job, outcome.base64);
  if (!upload.ok) {
    await recordFailure(job, "failed", upload.message);

    return true;
  }

  const done = upload.done ?? job.done + 1;
  const total = upload.total ?? job.total;
  await patchState({ failures: 0, lastError: "", done, total });

  return true;
}

/** Một vòng: tiếp tục việc đang vẽ dở (nếu có) hoặc xin mục mới → vẽ → đẩy ảnh. @returns false khi hết việc */
async function runOneItem() {
  const active = await readActive();
  if (active) {
    const outcome = await awaitActiveOutcome(active);

    return finishItem(active.job, outcome);
  }

  const reply = await fetchNextReply();
  trackNextErrorStreak(reply);
  const isRetryLimitReached = nextErrorStreak >= NEXT_ERROR_RETRIES;
  if (isRetryLimitReached) {
    nextErrorStreak = 0;
    throw new StopLoop(`Studio lỗi, đã thử ${NEXT_ERROR_RETRIES} lần: ${reply.message}`);
  }

  if (reply.kind === "idle") {
    await stopWith("idle", "");

    return false;
  }

  if (reply.kind !== "job") {
    await sleepBeforeAsking(reply);
    const state = await readState();
    const isStillRunning = state.status === "running";

    return isStillRunning;
  }

  await patchState({ done: reply.job.done, total: reply.job.total });
  const outcome = await drawInTab(reply.job);

  return finishItem(reply.job, outcome);
}

async function loop() {
  if (isLooping) {
    return;
  }

  isLooping = true;
  try {
    while ((await readState()).status === "running") {
      const hasMore = await runOneItem();
      if (!hasMore) {
        break;
      }
    }
  } catch (error) {
    const message = String(error?.message ?? error);
    await stopWith("error", message);
    notify(message);
  } finally {
    isLooping = false;
  }
}

function notify(message) {
  chrome.notifications.create({
    type: "basic",
    iconUrl: "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==",
    title: "Web Artist dừng",
    message: clampMessage(message, 200),
  }).catch?.(() => null);
}

async function start() {
  await patchState({ status: "running", failures: 0, lastError: "", stoppedByUser: false });
  await chrome.alarms.create(TICK_ALARM, { periodInMinutes: 0.5 });
  loop().catch((error) => console.warn("Web Artist loop:", error));
}

async function stop() {
  await stopWith("stopped", "");
  await patchState({ stoppedByUser: true });
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== TICK_ALARM) {
    return;
  }

  const state = await readState();
  if (state.status === "running" && !isLooping) {
    loop().catch((error) => console.warn("Web Artist loop:", error));
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "start") {
    start().then(() => sendResponse({ ok: true }));

    return true;
  }

  if (message?.type === "stop") {
    stop().then(() => sendResponse({ ok: true }));

    return true;
  }

  if (message?.type === "fetchImage") {
    if (!isAllowedImageHost(message.url)) {
      sendResponse({ ok: false, error: "Host ảnh không được phép" });

      return false;
    }

    fetch(message.url, { credentials: "include" })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const bytes = new Uint8Array(await response.arrayBuffer());
        const mime = response.headers.get("content-type") ?? "image/png";
        sendResponse({ ok: true, base64: bytesToBase64(bytes), mime });
      })
      .catch((error) => {
        const errorText = String(error?.message ?? error);
        sendResponse({ ok: false, error: errorText });
      });

    return true;
  }

  return false;
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== KEEPALIVE_PORT) {
    return;
  }

  port.onMessage.addListener(() => {});
});

/**
 * Tự khởi động: khi Chrome mở, khi cài/cập nhật/nạp lại extension, và mỗi WATCH_PERIOD_MINUTES phút nếu đang "Hết việc"
 * thì hỏi Studio lại — chủ kênh không phải bấm Bắt đầu. Chỉ "Dừng" (người bấm) và "Lỗi" (cần người xem) mới không tự chạy.
 */
async function autoStart() {
  await chrome.alarms.create(WATCH_ALARM, { periodInMinutes: WATCH_PERIOD_MINUTES });
  const state = await readState();
  const isUserStopped = state.status === "stopped" && state.stoppedByUser;
  const needsAttention = state.status === "error";
  const isBusy = state.status === "running" && isLooping;
  const shouldStayIdle = [isUserStopped, needsAttention, isBusy].some(Boolean);
  if (shouldStayIdle) {
    return;
  }

  await start();
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === WATCH_ALARM) {
    autoStart().catch((error) => console.warn("Web Artist tự khởi động:", error));
  }
});

chrome.runtime.onStartup.addListener(() => {
  autoStart().catch((error) => console.warn("Web Artist tự khởi động:", error));
});

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.alarms.create(WATCH_ALARM, { periodInMinutes: WATCH_PERIOD_MINUTES });
  await start();
});
