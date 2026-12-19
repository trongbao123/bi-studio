import { clampMessage, progressLabel } from "./lib.mjs";

/** Tuỳ chọn mặc định (giữ khớp options.js). */
const DEFAULTS = { studioUrl: "https://bistudio.vercel.app" };

const CHATGPT_HOME = "https://chatgpt.com/";
const STATE_KEY = "webArtistState";
const TICK_ALARM = "web-artist-tick";
const MAX_CONSECUTIVE_FAILURES = 3;
const WAIT_TAB_MS = 60_000;
const WAIT_DRAW_MS = 8 * 60_000;
const PING_TRIES = 20;
const IDLE_STATE = { status: "stopped", done: 0, total: 0, lastError: "", failures: 0, windowId: null, tabId: null };

/** Vòng lặp đang chạy trong worker này (worker bị tắt thì alarm dựng lại). */
let isLooping = false;

/** Lời hứa chờ kết quả vẽ theo token. */
const pendingDraws = new Map();

class StopLoop extends Error {}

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
 * @returns { status, data }
 */
async function studioCall(path, init) {
  const origin = await studioOrigin();
  const isBinary = Boolean(init?.bytes);
  const headers = isBinary ? { "Content-Type": init.contentType } : { "Content-Type": "application/json" };
  const body = isBinary ? init.bytes : JSON.stringify(init?.json ?? {});
  const studioReply = await fetch(`${origin}${path}`, { method: "POST", credentials: "include", headers, body });
  if (studioReply.status === 401) {
    throw new StopLoop("Đăng nhập Studio trước");
  }

  const data = await studioReply.json().catch(() => ({}));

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

/** Cửa sổ thu nhỏ + tab chatgpt.com; tái dùng nếu còn, tạo lại nếu bị đóng. */
async function ensureChatTab() {
  const state = await readState();
  if (state.tabId) {
    const tab = await chrome.tabs.get(state.tabId).catch(() => null);
    if (tab) {
      return tab.id;
    }
  }

  const created = await chrome.windows.create({ url: CHATGPT_HOME, state: "minimized", focused: false });
  const tabId = created.tabs[0].id;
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
 * Vẽ một mục trong tab chatgpt.
 * @param job - mục từ /next
 * @returns outcome { ok, base64 } | { ok: false, kind, message }
 */
async function drawInTab(job) {
  const tabId = await ensureChatTab();
  await openFreshChat(tabId);
  const token = `${job.videoId}:${job.file}:${Date.now()}`;
  const outcome = new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingDraws.delete(token);
      resolve({ ok: false, kind: "failed", message: "Hết hạn chờ ảnh (8 phút)" });
    }, WAIT_DRAW_MS);
    pendingDraws.set(token, (result) => {
      clearTimeout(timer);
      resolve(result);
    });
  });
  const ack = await chrome.tabs.sendMessage(tabId, { type: "draw", token, job });
  if (!ack?.ok) {
    pendingDraws.delete(token);

    const refusal = ack?.busy ? "Tab chatgpt đang bận" : "Content script từ chối";

    return { ok: false, kind: "failed", message: refusal };
  }

  return outcome;
}

/** Đẩy ảnh JPEG lên Studio. @returns true nếu Studio nhận (hoặc đã có ảnh) */
async function uploadImage(job, base64) {
  const query = `videoId=${job.videoId}&file=${encodeURIComponent(job.file)}`;
  const { status, data } = await studioCall(`/api/web-artist/image?${query}`, {
    bytes: base64ToBytes(base64),
    contentType: "image/jpeg",
  });
  if (status === 200 || status === 409) {
    return { ok: true, done: data.done, total: data.total };
  }

  const detail = data.error ?? "";
  const message = `Studio từ chối ảnh: HTTP ${status} ${detail}`.trim();

  return { ok: false, message };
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

/** Một vòng: xin mục → vẽ → đẩy ảnh. @returns false khi hết việc */
async function runOneItem() {
  const { data } = await studioCall("/api/web-artist/next");
  const job = data.job;
  if (!job) {
    await stopWith("idle", "");

    return false;
  }

  await patchState({ done: job.done, total: job.total });
  const outcome = await drawInTab(job);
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
  await patchState({ status: "running", failures: 0, lastError: "" });
  await chrome.alarms.create(TICK_ALARM, { periodInMinutes: 0.5 });
  loop().catch((error) => console.warn("Web Artist loop:", error));
}

async function stop() {
  await stopWith("stopped", "");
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

  if (message?.type === "drawResult") {
    pendingDraws.get(message.token)?.(message.outcome);
    pendingDraws.delete(message.token);

    return false;
  }

  if (message?.type === "fetchImage") {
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

chrome.runtime.onStartup.addListener(async () => {
  const state = await readState();
  if (state.status === "running") {
    await chrome.alarms.create(TICK_ALARM, { periodInMinutes: 0.5 });
  }
});
