import {
  CHATGPT_HOME_URL, NETWORK_ERROR_STATUS, activeKindOf, clampMessage, interpretNextReply, interpretWriteNextReply, isAllowedImageHost, isTransientStatus,
  needsImageReply, nextErrorStreakAfter, planActiveWait, planAfterWriteOutcome, routeWork, shouldAskWrite, startPatch,
} from "./lib.mjs";
import { STUDIO_ERROR_PREFIX, planRetry, shouldAutoStart, startRetryPatch } from "./retry-lib.mjs";
import {
  KEEPALIVE_PORT, MAX_CONSECUTIVE_FAILURES, StopLoop, TICK_ALARM, WATCH_ALARM, WATCH_PERIOD_MINUTES, clearActive, ensureChatTab, hasNewVersionOnDisk, keepAwakeSleep,
  openFreshChat, patchState, readActive, readSettings, readState, studioCall, writeActive,
} from "./core.js";
import { resumeWrite, writeStory } from "./write-flow.js";
import { resumeText, runTextJob } from "./text-flow.js";
import { planAfterTextOutcome, shouldAskText } from "./text-lib.mjs";

const WAIT_DRAW_MS = 8 * 60_000;
const POLL_STATUS_MS = 5_000;
const NEXT_ERROR_RETRIES = 3;
const NEXT_ERROR_BACKOFF_MS = 10_000;
/** Số lần đẩy ảnh tối đa khi lỗi mạng/máy chủ trước khi bỏ ảnh. */
const UPLOAD_TRIES = 3;
const UPLOAD_BACKOFF_MS = 5_000;
/** Trần số ảnh đẩy lỗi máy chủ trước khi chờ người: một chu kỳ đầu và một chu kỳ tự thử lại, vì mỗi ảnh tốn một lượt ChatGPT. */
const MAX_UPLOAD_FAILURES = 2 * MAX_CONSECUTIVE_FAILURES;

/** Vòng lặp đang chạy trong worker này (worker bị tắt thì alarm dựng lại). */
let isLooping = false;

/** Số lần liên tiếp /next trả lỗi (lỗi máy chủ không được hiểu là hết việc). */
let nextErrorStreak = 0;

async function reportEvent(job, kind, message) {
  const eventBody = { videoId: job.videoId, file: job.file, kind, message: clampMessage(message) };
  await studioCall("/api/web-artist/event", { json: eventBody }).catch((error) => {
    if (error instanceof StopLoop) {
      throw error;
    }

    console.warn("BI Studio Web: không gửi được event", error);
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
 * Chờ kết quả lượt vẽ bằng cách hỏi content script mỗi POLL_STATUS_MS (mỗi lần hỏi là một lời gọi API nên worker không bị tắt).
 * Kết quả nằm ở content script; worker bị tắt giữa chừng thì worker mới tiếp tục hỏi theo việc lưu trong storage.
 * @param active - việc đang vẽ lưu trong storage
 * @returns outcome { ok, base64 } | { ok: false, kind, message }
 */
async function awaitActiveOutcome(active) {
  while (true) {
    const plan = planActiveWait(active, Date.now(), WAIT_DRAW_MS);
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
  const tabId = await ensureChatTab(CHATGPT_HOME_URL);
  await openFreshChat(tabId, CHATGPT_HOME_URL);
  const token = `${job.videoId}:${job.file}:${Date.now()}`;
  const active = { kind: "draw", videoId: job.videoId, file: job.file, token, tabId, startedAt: Date.now(), job };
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

async function stopWith(status, message, retry = planRetry({ isRetryable: false })) {
  const lastError = message ?? "";
  await patchState({ status, lastError, work: null, write: null, text: null, ...retry });
  await chrome.alarms.clear(TICK_ALARM);
}

async function recordFailure({ job, message, isServerError = false }) {
  await reportEvent(job, "failed", message);
  const state = await readState();
  const failures = state.failures + 1;
  const serverFailures = Number(state.serverFailures ?? 0) + Number(isServerError);
  const uploadFailures = Number(state.uploadFailures ?? 0) + Number(isServerError);
  await patchState({ failures, serverFailures, uploadFailures, lastError: message });
  const isUploadCeilingReached = isServerError && uploadFailures >= MAX_UPLOAD_FAILURES;
  if (isUploadCeilingReached) {
    throw new StopLoop(`Đẩy ảnh lỗi ${uploadFailures} lần, đã tự thử lại mà chưa được. Kiểm Studio rồi bấm Bắt đầu. (${message})`);
  }

  if (failures >= MAX_CONSECUTIVE_FAILURES) {
    const isRetryable = serverFailures >= failures;
    throw new StopLoop(`Dừng sau ${failures} lỗi liên tiếp: ${message}`, { isRetryable });
  }
}

/**
 * Hỏi Studio mục kế tiếp.
 * @returns kết quả của interpretNextReply
 */
async function fetchNextReply() {
  const { status, data } = await studioCall("/api/web-artist/next");

  const reply = interpretNextReply(status, data);
  const isTransient = isTransientStatus(status);

  return { ...reply, isTransient };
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
    await recordFailure({ job, message: outcome.message });

    return true;
  }

  const upload = await uploadImage(job, outcome.base64);
  if (!upload.ok) {
    const isServerError = isTransientStatus(upload.status);
    await recordFailure({ job, message: upload.message, isServerError });

    return true;
  }

  const done = upload.done ?? job.done + 1;
  const total = upload.total ?? job.total;
  await patchState({ failures: 0, serverFailures: 0, uploadFailures: 0, retryCount: 0, lastError: "", done, total });

  return true;
}

/**
 * Hỏi Studio việc chữ (tiêu đề, mô tả): đi trước mọi việc vì video đang chờ nó mới dựng được.
 * @returns kết quả hiểu trả lời, hoặc "idle" khi đang tạm ngưng
 */
async function fetchTextReply() {
  const state = await readState();
  if (!shouldAskText({ state, now: Date.now() })) {
    return { kind: "idle" };
  }

  const { status, data } = await studioCall("/api/web-text/next");

  return interpretWriteNextReply(status, data);
}

/**
 * Chọn việc kế tiếp: việc chữ trước; không có thì theo thứ tự viết rồi vẽ như cũ.
 * @returns việc, kèm `warning` khi việc chữ lỗi mà việc khác vẫn chạy được
 */
async function chooseNextWork() {
  const textReply = await fetchTextReply();
  if (textReply.kind === "job") {
    return { kind: "text", job: textReply.job };
  }

  const work = await chooseWork();
  if (textReply.kind !== "error") {
    return work;
  }

  return { ...work, warning: work.warning ?? `(tiêu đề, mô tả) ${textReply.message}` };
}

/**
 * Xong việc chữ: ghi kết quả theo planAfterTextOutcome.
 * @param outcome - kết quả của runTextJob/resumeText
 * @returns true để vòng lặp chạy tiếp
 */
async function finishText(outcome) {
  const state = await readState();
  const plan = planAfterTextOutcome({ outcome, state, now: Date.now() });
  const recovered = outcome.ok ? { retryCount: 0 } : {};
  await patchState({ ...plan.patch, ...recovered });
  if (plan.dropActive) {
    await clearActive();
  }

  if (plan.retryAfterMs > 0) {
    await keepAwakeSleep(plan.retryAfterMs);
  }

  return true;
}

/**
 * Hỏi Studio việc kế tiếp: việc viết trước (trừ khi đang tạm ngưng vì hết lượt), chỉ hỏi việc vẽ khi không có việc viết.
 * @returns kết quả của routeWork
 */
async function chooseWork() {
  const settings = await readSettings();
  const state = await readState();
  const asksWrite = shouldAskWrite({ writeEnabled: settings.writeEnabled, writePausedUntil: state.writePausedUntil }, Date.now());
  const writeReply = asksWrite ? await fetchWriteReply() : { kind: "idle" };
  const imageReply = needsImageReply(writeReply) ? await fetchNextReply() : null;

  return routeWork(writeReply, imageReply);
}

/**
 * Hỏi Studio chương cần viết.
 * @returns kết quả của interpretWriteNextReply
 */
async function fetchWriteReply() {
  const { status, data } = await studioCall("/api/web-writer/next");

  return interpretWriteNextReply(status, data);
}

async function finishWrite(outcome) {
  const state = await readState();
  const plan = planAfterWriteOutcome({ outcome, state, now: Date.now() });
  const recovered = outcome.ok ? { serverFailures: 0, retryCount: 0 } : {};
  await patchState({ ...plan.patch, ...recovered });
  if (plan.stopMessage) {
    throw new StopLoop(plan.stopMessage);
  }

  if (plan.retryAfterMs > 0) {
    await keepAwakeSleep(plan.retryAfterMs);
  }

  return true;
}

async function resumeActive(active) {
  if (activeKindOf(active) === "text") {
    const answered = await resumeText(active);

    return finishText(answered);
  }

  if (activeKindOf(active) === "write") {
    const resumed = await resumeWrite(active);

    return finishWrite(resumed);
  }

  const outcome = await awaitActiveOutcome(active);

  return finishItem(active.job, outcome);
}

async function runOneItem() {
  const active = await readActive();
  if (active) {
    return resumeActive(active);
  }

  const work = await chooseNextWork();
  trackNextErrorStreak(work);
  if (work.warning) {
    await patchState({ lastError: `Việc viết lỗi: ${work.warning}` });
  }

  const isRetryLimitReached = nextErrorStreak >= NEXT_ERROR_RETRIES;
  if (isRetryLimitReached) {
    nextErrorStreak = 0;
    const isRetryable = Boolean(work.isTransient);
    throw new StopLoop(`${STUDIO_ERROR_PREFIX} ${NEXT_ERROR_RETRIES} lần: ${work.message}`, { isRetryable });
  }

  if (work.kind === "idle") {
    const idleNotice = work.warning ? `Việc viết lỗi: ${work.warning}` : "";
    await stopWith("idle", idleNotice);

    return false;
  }

  if (work.kind === "text") {
    const answered = await runTextJob(work.job);

    return finishText(answered);
  }

  if (work.kind === "write") {
    const written = await writeStory(work.job);

    return finishWrite(written);
  }

  if (work.kind !== "image") {
    await sleepBeforeAsking(work);
    const state = await readState();

    return state.status === "running";
  }

  await patchState({ work: "image", done: work.job.done, total: work.job.total });
  const outcome = await drawInTab(work.job);

  return finishItem(work.job, outcome);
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
    await stopAfterError(error);
  } finally {
    isLooping = false;
  }
}

async function stopAfterError(error) {
  const message = String(error?.message ?? error);
  const state = await readState();
  if (state.stoppedByUser) {
    return;
  }

  const isRetryable = Boolean(error?.isRetryable);
  const isSteady = Boolean(error?.isSteady);
  const retry = planRetry({ isRetryable, isSteady, retryCount: state.retryCount, now: Date.now() });
  await stopWith("error", message, retry);
  const isRepeatedRetry = retry.retryCount > 1;
  if (!isRepeatedRetry) {
    notify(message);
  }
}

function notify(message) {
  chrome.notifications.create({
    type: "basic",
    iconUrl: "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==",
    title: "BI Studio Web dừng",
    message: clampMessage(message, 200),
  }).catch?.(() => null);
}

async function start(isManual = false) {
  await patchState({ ...startPatch({ isManual }), ...startRetryPatch({ isManual }) });
  if (isManual) {
    await patchState({ textPausedUntil: 0, textFailures: 0 });
  }

  await chrome.alarms.create(TICK_ALARM, { periodInMinutes: 0.5 });
  loop().catch((error) => console.warn("BI Studio Web loop:", error));
}

async function stop() {
  const userStop = { ...planRetry({ isRetryable: false }), stoppedByUser: true };
  await stopWith("stopped", "", userStop);
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== TICK_ALARM) {
    return;
  }

  const state = await readState();
  if (state.status === "running" && !isLooping) {
    loop().catch((error) => console.warn("BI Studio Web loop:", error));
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "start") {
    start(true).then(() => sendResponse({ ok: true }));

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

/** Chỉ nạp lại khi không có việc dở: nạp lại làm mất kết nối với tab đang vẽ hoặc viết. */
async function shouldReload() {
  const active = await readActive();
  const isBusy = isLooping || Boolean(active);

  return !isBusy && hasNewVersionOnDisk();
}

async function autoStart() {
  await chrome.alarms.create(WATCH_ALARM, { periodInMinutes: WATCH_PERIOD_MINUTES });
  if (await shouldReload()) {
    chrome.runtime.reload();

    return;
  }

  const state = await readState();
  if (!shouldAutoStart({ state, isLooping, now: Date.now() })) {
    return;
  }

  await start();
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === WATCH_ALARM) {
    autoStart().catch((error) => console.warn("BI Studio Web tự khởi động:", error));
  }
});

chrome.runtime.onStartup.addListener(() => {
  autoStart().catch((error) => console.warn("BI Studio Web tự khởi động:", error));
});

chrome.runtime.onInstalled.addListener(() => {
  autoStart().catch((error) => console.warn("BI Studio Web tự khởi động:", error));
});
