/**
 * Phần dùng chung của service worker: trạng thái lưu trong storage, việc đang chạy dở, gọi Studio bằng cookie phiên,
 * cửa sổ web AI gọn và chờ không để worker bị tắt. background.js (vòng lặp, vẽ ảnh) và write-flow.js (viết truyện) cùng dùng.
 */
import { NETWORK_ERROR_STATUS, SETTINGS_DEFAULTS, badgeLabelFor, chatWindowBounds } from "./lib.mjs";
import { LOGIN_REQUIRED_MESSAGE } from "./retry-lib.mjs";

export const STATE_KEY = "webArtistState";

/**
 * Việc đang chạy dở (vẽ hoặc viết, phân biệt bằng `kind`): worker mới dậy tiếp tục chờ đúng việc này.
 * Giữ khoá cũ "webArtistActiveDraw" để bản ghi đang dở của bản chỉ vẽ vẫn đọc được sau khi cập nhật.
 */
export const ACTIVE_KEY = "webArtistActiveDraw";

/** Tên port giữ worker sống (khớp content-common.js). */
export const KEEPALIVE_PORT = "web-artist-keepalive";
export const TICK_ALARM = "web-artist-tick";

/** Alarm tự hỏi Studio có việc mới khi đang "Hết việc". */
export const WATCH_ALARM = "web-artist-watch";

/** Chu kỳ tự hỏi Studio (phút). */
export const WATCH_PERIOD_MINUTES = 3;
export const MAX_CONSECUTIVE_FAILURES = 3;
const WAIT_TAB_MS = 60_000;
const PING_TRIES = 20;
const SLEEP_CHUNK_MS = 10_000;

/** Trạng thái ban đầu; `writePausedUntil` là mốc (ms) thử lại việc viết sau khi mọi web hết lượt; `work` là loại việc đang chạy ("image" | "write" | null), `write` là chương đang viết. */
export const IDLE_STATE = {
  status: "stopped", done: 0, total: 0, lastError: "", failures: 0, writePausedUntil: 0, windowId: null, tabId: null, work: null, write: null, storiesDone: 0,
};

/** Dừng vòng lặp với thông điệp cho chủ kênh; `isRetryable` là lỗi tạm (máy chủ/mạng) nên alarm canh được tự chạy lại, `isSteady` là thử lại đều đặn không giãn. */
export class StopLoop extends Error {
  /**
   * @param message - thông điệp cho chủ kênh
   * @param options - { isRetryable, isSteady }, mặc định cần người xử lý
   */
  constructor(message, { isRetryable = false, isSteady = false } = {}) {
    super(message);
    this.isRetryable = isRetryable;
    this.isSteady = isSteady;
  }
}

export async function readState() {
  const stored = await chrome.storage.local.get(STATE_KEY);
  const saved = stored[STATE_KEY] ?? {};

  return { ...IDLE_STATE, ...saved };
}

let lastWrite = Promise.resolve();

async function mergeState(patch) {
  const next = { ...(await readState()), ...patch };
  await chrome.storage.local.set({ [STATE_KEY]: next });
  await chrome.action.setBadgeText({ text: badgeLabelFor(next) });

  return next;
}

/**
 * Ghi một phần trạng thái và cập nhật huy hiệu. Các lần ghi xếp hàng: đọc rồi ghi không nguyên tử nên ghi chồng làm mất lệnh Dừng.
 * @param patch - các trường đổi
 * @returns trạng thái mới
 */
export function patchState(patch) {
  const write = Promise.allSettled([lastWrite]).then(() => mergeState(patch));
  lastWrite = write;

  return write;
}

export async function readActive() {
  const stored = await chrome.storage.local.get(ACTIVE_KEY);

  return stored[ACTIVE_KEY] ?? null;
}

export async function writeActive(active) {
  await chrome.storage.local.set({ [ACTIVE_KEY]: active });
}

export async function clearActive() {
  await chrome.storage.local.remove(ACTIVE_KEY);
}

/** Tuỳ chọn đã lưu, ghép với mặc định. */
export async function readSettings() {
  return chrome.storage.local.get(SETTINGS_DEFAULTS);
}

/** Đợi ms mili giây nhưng gọi API extension mỗi SLEEP_CHUNK_MS để worker không bị tắt; dừng sớm khi người dùng bấm Dừng. */
export async function keepAwakeSleep(ms) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, Math.min(SLEEP_CHUNK_MS, deadline - Date.now())));
    if ((await readState()).status !== "running") {
      return;
    }
  }
}

async function studioOrigin() {
  const settings = await readSettings();

  return String(settings.studioUrl || SETTINGS_DEFAULTS.studioUrl).replace(/\/+$/, "");
}

/**
 * Gọi Studio bằng cookie phiên sẵn có.
 * @param path - đường dẫn API (có thể kèm query)
 * @param init - { json } hoặc { bytes, contentType }
 * @returns { status, data } — status NETWORK_ERROR_STATUS khi fetch bị reject (lỗi mạng); data null khi thân không phải JSON
 */
export async function studioCall(path, init) {
  const origin = await studioOrigin();
  const isBinary = Boolean(init?.bytes);
  const headers = isBinary ? { "Content-Type": init.contentType } : { "Content-Type": "application/json" };
  const body = isBinary ? init.bytes : JSON.stringify(init?.json ?? {});
  const studioReply = await fetch(`${origin}${path}`, { method: "POST", credentials: "include", headers, body }).catch(() => null);
  if (!studioReply) {
    return { status: NETWORK_ERROR_STATUS, data: null };
  }

  if (studioReply.status === 401) {
    throw new StopLoop(LOGIN_REQUIRED_MESSAGE, { isRetryable: true, isSteady: true });
  }

  const data = await studioReply.json().catch(() => null);

  return { status: studioReply.status, data };
}

/**
 * Trên đĩa có bản extension khác bản đang chạy không. Chrome không tự nạp code mới của extension tải thủ công.
 * @returns false khi cùng phiên bản hoặc không đọc được tệp
 */
export async function hasNewVersionOnDisk() {
  const manifestUrl = chrome.runtime.getURL("manifest.json");
  const manifest = await fetch(manifestUrl, { cache: "no-store" }).then((reply) => reply.json()).catch(() => null);
  const running = chrome.runtime.getManifest().version;

  return Boolean(manifest?.version) && manifest.version !== running;
}

/**
 * Cửa sổ gọn kiểu ứng dụng (không thanh địa chỉ/tab), đặt góc phải cửa sổ Chrome đang dùng, không giành focus;
 * tái dùng nếu còn, tạo lại nếu bị đóng. Dùng chung cho ChatGPT (vẽ, viết) và Gemini (viết).
 * Không thu nhỏ cửa sổ: Chrome bóp timer trang ẩn tới ~1 lần/phút; tab đặt autoDiscardable=false để Memory Saver không bỏ.
 * @param homeUrl - trang mở khi phải tạo cửa sổ mới
 * @returns id tab
 */
export async function ensureChatTab(homeUrl) {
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
  const created = await chrome.windows.create({ url: homeUrl, type: "popup", focused: false, ...bounds });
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

  throw new Error("Tab web AI tải quá lâu");
}

/**
 * Mở trang mới trong tab và chờ content script sẵn sàng.
 * @param tabId - tab web AI
 * @param url - trang cần mở (chat mới)
 */
export async function openFreshChat(tabId, url) {
  await chrome.tabs.update(tabId, { url });
  await new Promise((resolve) => setTimeout(resolve, 800));
  await waitTabComplete(tabId);
  for (let attempt = 0; attempt < PING_TRIES; attempt += 1) {
    const reply = await chrome.tabs.sendMessage(tabId, { type: "ping" }).catch(() => null);
    if (reply?.ok) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  throw new Error(`Không thấy content script trên ${new URL(url).hostname} (đã đăng nhập chưa?)`);
}

/**
 * Người dùng còn để vòng lặp chạy không (chưa bấm Dừng, chưa có lỗi dừng vòng).
 * @returns true khi trạng thái là "running"
 */
export async function isLoopRunning() {
  const state = await readState();
  const isRunning = state.status === "running";

  return isRunning;
}
