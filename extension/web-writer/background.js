/** Thứ tự web AI khi hỏng thì sang web kế: Gemini trước, ChatGPT dự phòng. */
const SITES = ["gemini", "chatgpt"];

/** Tuỳ chọn mặc định; trang tuỳ chọn ghi đè (giữ khớp DEFAULTS trong options.js). */
const DEFAULTS = { geminiUrl: "https://gemini.google.com/u/6/app", geminiModel: "neon medium", chatgptUrl: "" };

const CHATGPT_HOME = "https://chatgpt.com/";

/** Khoá chrome.storage.session lưu lượt viết đang chạy (service worker có thể bị tắt giữa chừng). */
const RUN_KEY = "webWriterRun";

/** Một lượt viết bỏ cuộc sau chừng này phút nếu web không trả lời. */
const RUN_TIMEOUT_MINUTES = 35;

const MS_PER_MINUTE = 60_000;

/**
 * Đọc lượt viết đang chạy.
 * @returns lượt viết hoặc null
 */
async function currentRun() {
  const stored = await chrome.storage.session.get(RUN_KEY);
  return stored[RUN_KEY] ?? null;
}

/**
 * Ghi lượt viết đang chạy (null = rảnh).
 * @param run - lượt viết
 */
async function saveRun(run) {
  await chrome.storage.session.set({ [RUN_KEY]: run });
}

/**
 * URL mở web AI theo tuỳ chọn.
 * @param site - gemini | chatgpt
 * @param settings - tuỳ chọn
 * @returns URL
 */
function siteUrl(site, settings) {
  if (site === "gemini") {
    return settings.geminiUrl || DEFAULTS.geminiUrl;
  }

  return settings.chatgptUrl || CHATGPT_HOME;
}

/**
 * Gọi API Studio bằng phiên đăng nhập sẵn có của Chrome.
 * @param origin - địa chỉ Studio
 * @param path - đường dẫn API
 * @param body - thân JSON
 * @returns JSON trả về
 */
async function studioPost(origin, path, body) {
  const requestBody = JSON.stringify(body ?? {});
  const studioResponse = await fetch(`${origin}${path}`, {
    method: "POST", credentials: "include",
    headers: { "Content-Type": "application/json" }, body: requestBody,
  });
  const statusError = `HTTP ${studioResponse.status}`;
  const studioReply = await studioResponse.json().catch(() => ({ error: statusError }));
  if (!studioResponse.ok) {
    throw new Error(studioReply.error ?? statusError);
  }

  return studioReply;
}

/**
 * Báo lượt viết hỏng ngay khi không tiêm được bộ gõ vào trang web.
 * @param error - lỗi từ chrome.scripting / chrome.tabs
 */
function reportInjectFailure(error) {
  const reason = `không chạy được trong trang: ${error?.message ?? error}`;
  finishSite({ ok: false, error: reason }).catch((finishError) => console.warn("Web Writer:", finishError));
}

/**
 * Tiêm writer.js vào tab web AI rồi giao prompt hồi đầu.
 * @param tabId - tab web AI
 * @param writeRequest - lệnh viết gửi cho writer.js
 */
async function injectWriter(tabId, writeRequest) {
  const target = { tabId };
  await chrome.scripting.executeScript({ target, files: ["writer.js"] });
  await chrome.tabs.sendMessage(tabId, writeRequest);
}

/**
 * Chờ tab tải xong (hoặc đã xong sẵn) rồi tiêm bộ gõ đúng một lần.
 * @param tabId - tab web AI
 * @param writeRequest - lệnh viết gửi cho writer.js
 */
async function injectWhenLoaded(tabId, writeRequest) {
  let hasStarted = false;
  const startOnce = () => {
    if (hasStarted) {
      return;
    }

    hasStarted = true;
    chrome.tabs.onUpdated.removeListener(onTabUpdated);
    injectWriter(tabId, writeRequest).catch(reportInjectFailure);
  };
  function onTabUpdated(updatedTabId, change) {
    const isLoaded = updatedTabId === tabId && change.status === "complete";
    if (isLoaded) {
      startOnce();
    }
  }
  chrome.tabs.onUpdated.addListener(onTabUpdated);
  const tab = await chrome.tabs.get(tabId);
  if (tab.status === "complete") {
    startOnce();
  }
}

/**
 * Mở web AI trong cửa sổ thu nhỏ rồi chạy bộ gõ prompt trong trang đó.
 * @param run - lượt viết đang chạy
 */
async function startSite(run) {
  const settings = await chrome.storage.local.get(DEFAULTS);
  const site = SITES[run.siteIndex];
  const url = siteUrl(site, settings);
  const created = await chrome.windows.create({ url, state: "minimized", focused: false });
  const tabId = created.tabs[0].id;
  const startedAt = Date.now();
  await saveRun({ ...run, windowId: created.id, tabId, part: 1, startedAt });
  const writeRequest = { type: "write", site, prompt: run.job.prompt, model: settings.geminiModel };
  await injectWhenLoaded(tabId, writeRequest);
}

/**
 * Đóng cửa sổ của lượt viết, bỏ qua nếu chủ kênh đã tự đóng.
 * @param run - lượt viết
 */
async function closeRunWindow(run) {
  if (run?.windowId) {
    await chrome.windows.remove(run.windowId).catch(() => null);
  }
}

/**
 * Xin chương cần viết và bắt đầu từ web đầu tiên; lượt cũ quá {@link RUN_TIMEOUT_MINUTES} phút thì bỏ.
 * @param origin - địa chỉ Studio vừa mở
 */
async function beginRun(origin) {
  const running = await currentRun();
  const isStale = Boolean(running) && Date.now() - running.startedAt > RUN_TIMEOUT_MINUTES * MS_PER_MINUTE;
  if (running && !isStale) {
    return;
  }

  if (isStale) {
    await closeRunWindow(running);
  }

  const { job } = await studioPost(origin, "/api/web-writer/next");
  if (!job) {
    await saveRun(null);
    return;
  }

  await startSite({ origin, job, siteIndex: 0, errors: [] });
}

/**
 * Gửi prompt hồi kế vào cùng khung chat (web còn nhớ các hồi trước).
 * @param run - lượt viết
 * @param prompt - prompt hồi kế
 */
async function continueInSameChat(run, prompt) {
  const next = { ...run, part: run.part + 1, startedAt: Date.now() };
  const site = SITES[run.siteIndex];

  await saveRun(next);
  await chrome.tabs.sendMessage(run.tabId, { type: "write", site, prompt });
}

/**
 * Gửi một hồi về Studio.
 * @param run - lượt viết
 * @param message - kết quả từ writer.js
 * @returns `{ reply }` khi Studio nhận, `{ failure }` khi web hoặc Studio báo lỗi
 */
async function submitPart(run, message) {
  if (!message.ok) {
    return { failure: message.error };
  }

  const site = SITES[run.siteIndex];
  const partResult = { chapterId: run.job.chapterId, part: run.part, answer: message.answer, site };
  try {
    const reply = await studioPost(run.origin, "/api/web-writer/result", partResult);
    return { reply };
  } catch (error) {
    const failure = String(error?.message ?? error);
    return { failure };
  }
}

/**
 * Chuyển lượt viết hỏng sang web kế, viết lại từ hồi đầu; hết web thì dừng.
 * @param run - lượt viết vừa hỏng
 * @param failure - lý do hỏng
 */
async function switchToNextSite(run, failure) {
  const siteFailure = { chapterId: run.job.chapterId, site: SITES[run.siteIndex], part: run.part, message: failure };
  await studioPost(run.origin, "/api/web-writer/event", siteFailure).catch((error) => console.warn("Web Writer:", error));
  const errors = [...run.errors, `${SITES[run.siteIndex]} hồi ${run.part}: ${failure}`];
  const nextIndex = run.siteIndex + 1;
  if (nextIndex >= SITES.length) {
    console.warn("Web Writer: cả hai web đều hỏng", errors);
    await saveRun(null);
    return;
  }

  await startSite({ ...run, siteIndex: nextIndex, errors });
}

/**
 * Web trả lời một hồi: gửi Studio; Studio còn đòi hồi kế thì viết tiếp cùng khung chat; xong một truyện thì dừng
 * (mỗi lần mở Studio một truyện); hỏng thì sang web kế.
 * @param message - kết quả từ writer.js
 */
async function finishSite(message) {
  const run = await currentRun();
  if (!run) {
    return;
  }

  const { reply, failure } = await submitPart(run, message);
  if (reply && !reply.done) {
    await continueInSameChat(run, reply.prompt);
    return;
  }

  await closeRunWindow(run);
  if (failure) {
    await switchToNextSite(run, failure);
    return;
  }

  await saveRun(null);
}

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "studio-open") {
    beginRun(message.origin).catch((error) => console.warn("Web Writer:", error));
  }
  if (message?.type === "web-answer") {
    finishSite(message).catch((error) => console.warn("Web Writer:", error));
  }
});
