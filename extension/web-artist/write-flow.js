/**
 * Luồng viết một chương: viết hồi đầu trên Gemini, gửi Studio, nhận prompt hồi kế và viết tiếp trong cùng khung chat;
 * web hỏng thì viết lại từ hồi đầu trên web kế (ChatGPT). Việc đang viết lưu trong storage để worker bị tắt giữa chừng vẫn tiếp tục.
 */
import { WRITE_SITES, clampMessage, interpretWriteResult, planActiveWait, planAfterWriteFailure, writeSiteUrl } from "./lib.mjs";
import { StopLoop, clearActive, ensureChatTab, isLoopRunning, keepAwakeSleep, openFreshChat, patchState, readSettings, studioCall, writeActive } from "./core.js";

/** Hạn chờ web viết xong một hồi (khớp hạn của content script). */
const WAIT_WRITE_MS = 30 * 60_000;
const POLL_STATUS_MS = 5_000;

/** Số lần gửi hồi về Studio khi lỗi mạng/máy chủ (một hồi tốn một lượt web nên không bỏ ngay). */
const SUBMIT_TRIES = 3;
const SUBMIT_BACKOFF_MS = 5_000;

/** Loại outcome nội bộ khi chủ kênh bấm Dừng giữa lúc chờ. */
const STOPPED_KIND = "stopped";

/**
 * Bản ghi việc viết đang chạy.
 * @param job - { chapterId, title, prompt } từ /api/web-writer/next
 * @returns bản ghi ban đầu, chưa mở web
 */
function newWriteRecord(job) {
  return { kind: "write", job, siteIndex: 0, part: 1, token: "", tabId: 0, startedAt: Date.now(), isOpened: false, failures: [], words: 0, pendingPrompt: "" };
}

/**
 * Cập nhật phần "đang viết" của popup.
 * @param record - bản ghi việc viết (kèm số từ Studio đã gom)
 */
async function showWriting(record) {
  const { chapterId, title } = record.job;
  const site = WRITE_SITES[record.siteIndex];
  await patchState({ work: "write", write: { chapterId, title, part: record.part, site, words: record.words } });
}

/**
 * Mở web AI đang viết trong cửa sổ gọn nếu chưa mở.
 * @param record - bản ghi việc viết
 * @returns bản ghi đã có tabId và isOpened
 */
async function openSite(record) {
  if (record.isOpened) {
    return record;
  }

  const settings = await readSettings();
  const url = writeSiteUrl(WRITE_SITES[record.siteIndex], settings);
  const tabId = await ensureChatTab(url);
  await openFreshChat(tabId, url);

  return { ...record, tabId, isOpened: true };
}

/**
 * Giao một lượt viết cho content script (mở web nếu cần), lưu bản ghi để worker dậy lại biết đang chờ gì.
 * @param record - bản ghi việc viết
 * @param prompt - prompt hồi này
 * @returns { record, failure } — failure là outcome lỗi khi không mở được web hoặc content script từ chối
 */
async function beginTurn(record, prompt) {
  let opened = record;
  try {
    opened = await openSite(record);
  } catch (error) {
    return { record, failure: { ok: false, kind: "failed", message: String(error?.message ?? error) } };
  }

  const token = `w:${opened.job.chapterId}:${opened.part}:${Date.now()}`;
  const turn = { ...opened, token, startedAt: Date.now(), pendingPrompt: "" };
  await writeActive(turn);
  const settings = await readSettings();
  const job = { prompt, model: settings.geminiModel };
  const ack = await chrome.tabs.sendMessage(turn.tabId, { type: "write", token, job }).catch(() => null);
  if (!ack?.ok) {
    await clearActive();
    const refusal = ack?.busy ? "Tab web đang bận" : "Content script từ chối hoặc không phản hồi";

    return { record: turn, failure: { ok: false, kind: "failed", message: refusal } };
  }

  return { record: turn, failure: null };
}

/**
 * Chờ kết quả lượt viết bằng cách hỏi content script mỗi POLL_STATUS_MS (mỗi lần hỏi là một lời gọi API nên worker không bị tắt).
 * Kết quả đã xong luôn được trả, bất kể hạn 30 phút (hạn chỉ áp khi web còn đang viết) và bất kể Dừng (hồi đã viết xong thì gửi trước rồi mới dừng).
 * Không xoá kết quả ở content script: chỉ ackTurn sau khi Studio đã nhận, để worker dậy lại còn gửi lại được.
 * @param record - bản ghi việc viết đã giao lượt
 * @param waitMs - hạn chờ một lượt
 * @returns { ok: true, answer } | { ok: false, kind, message } (kind "stopped" khi chủ kênh bấm Dừng)
 */
export async function awaitTurnOutcome({ record, waitMs = WAIT_WRITE_MS }) {
  while (true) {
    const reply = await chrome.tabs.sendMessage(record.tabId, { type: "status", token: record.token }).catch(() => null);
    if (reply?.state === "done") {
      return reply.outcome;
    }

    if (!(await isLoopRunning())) {
      return { ok: false, kind: STOPPED_KIND, message: "Đã dừng" };
    }

    if (reply?.state !== "running") {
      return { ok: false, kind: "failed", message: "Tab web bị tải lại hoặc đóng khi đang viết" };
    }

    const plan = planActiveWait(record, Date.now(), waitMs);
    if (plan.action === "expired") {
      return { ok: false, kind: "failed", message: "Hết hạn chờ web trả lời" };
    }

    await new Promise((resolve) => setTimeout(resolve, Math.min(POLL_STATUS_MS, plan.remainingMs)));
  }
}

/**
 * Báo content script xoá kết quả của lượt đã được Studio xử lý xong.
 * @param record - bản ghi của lượt vừa xử lý
 */
async function ackTurn(record) {
  await chrome.tabs.sendMessage(record.tabId, { type: "ack", token: record.token }).catch(() => null);
}

/**
 * Dừng sạch vì chủ kênh bấm Dừng: xoá việc dở để lần Bắt đầu sau không tiếp tục lượt cũ.
 * @returns kết quả "stopped"
 */
async function stopWrite() {
  await clearActive();

  return { ok: false, stopped: true, message: "Đã dừng" };
}

/**
 * Báo Studio một web hỏng để trang theo dõi hiển thị; lỗi mạng chỉ ghi cảnh báo.
 * @param record - bản ghi việc viết
 * @param message - lý do
 */
async function reportSiteFailure(record, message) {
  const body = { chapterId: record.job.chapterId, site: WRITE_SITES[record.siteIndex], part: record.part, message: clampMessage(message) };
  await studioCall("/api/web-writer/event", { json: body }).catch((error) => {
    if (error instanceof StopLoop) {
      throw error;
    }

    console.warn("BI Studio Web: không gửi được event viết", error);
  });
}

/**
 * Gửi một hồi về Studio; lỗi mạng/máy chủ thì thử lại có giới hạn.
 * @param record - bản ghi việc viết
 * @param answer - JSON truyện lấy từ web
 * @returns kết quả của interpretWriteResult
 */
async function submitPart(record, answer) {
  const site = WRITE_SITES[record.siteIndex];
  const body = { chapterId: record.job.chapterId, part: record.part, answer, site };
  let verdict = { kind: "retry", message: "" };
  for (let attempt = 0; attempt < SUBMIT_TRIES && verdict.kind === "retry"; attempt += 1) {
    if (attempt > 0) {
      await patchState({ lastError: `${verdict.message} — thử gửi hồi lại` });
      await keepAwakeSleep(SUBMIT_BACKOFF_MS);
    }

    const { status, data } = await studioCall("/api/web-writer/result", { json: body });
    verdict = interpretWriteResult(status, data);
  }

  return verdict;
}

/**
 * Một web hỏng: báo Studio rồi theo kế hoạch (sang web kế viết lại từ hồi đầu, bỏ chương, hoặc dừng vì hết lượt).
 * @param record - bản ghi việc viết
 * @param failure - { kind, message }
 * @returns { next: bản ghi viết lại trên web kế } | { result: kết quả cuối }
 */
async function failSite(record, failure) {
  await reportSiteFailure(record, failure.message);
  const site = WRITE_SITES[record.siteIndex];
  const failures = [...record.failures, { site, kind: failure.kind, message: failure.message }];
  const priorKinds = record.failures.map((each) => each.kind);
  const plan = planAfterWriteFailure({ siteIndex: record.siteIndex, kind: failure.kind, priorKinds });

  await clearActive();
  if (plan.action === "switch") {
    const next = { ...record, siteIndex: plan.siteIndex, part: 1, words: 0, isOpened: false, failures, pendingPrompt: "" };

    return { next };
  }

  if (plan.action === "abandon") {
    return { result: { ok: false, abandoned: true, message: failure.message } };
  }

  const summary = failures.map((each) => `${each.site}: ${each.message}`).join(" | ");
  if (plan.action === "stop-limit") {
    return { result: { ok: false, kind: "limit", message: summary } };
  }

  return { result: { ok: false, kind: "failed", message: summary } };
}

/**
 * Chạy việc viết tới khi xong hoặc hết cách. `firstPrompt` rỗng nghĩa là đang tiếp tục lượt đã giao trước khi worker bị tắt
 * (hoặc `record.pendingPrompt` còn thì giao prompt hồi kế đó).
 * @param start - bản ghi việc viết
 * @param firstPrompt - prompt giao ngay, hoặc null khi tiếp tục lượt dở
 * @returns { ok: true, words } | { ok: false, abandoned } | { ok: false, stopped } | { ok: false, kind, message }
 */
async function driveWrite(start, firstPrompt) {
  let current = start;
  let prompt = firstPrompt || start.pendingPrompt || null;
  while (true) {
    if (!(await isLoopRunning())) {
      return stopWrite();
    }

    let outcome = null;
    if (prompt) {
      const began = await beginTurn(current, prompt);
      current = began.record;
      outcome = began.failure;
      await showWriting(current);
    }

    prompt = null;
    outcome = outcome ?? (await awaitTurnOutcome({ record: current }));
    if (outcome.kind === STOPPED_KIND) {
      return stopWrite();
    }

    if (outcome.ok) {
      const verdict = await submitPart(current, outcome.answer);
      if (verdict.kind === "retry") {
        return { ok: false, kind: "studio", message: verdict.message };
      }

      if (verdict.kind === "done") {
        await clearActive();
        await ackTurn(current);

        return { ok: true, words: verdict.words };
      }

      if (verdict.kind === "continue") {
        const next = { ...current, part: current.part + 1, words: verdict.words ?? current.words, pendingPrompt: verdict.prompt };
        await writeActive(next);
        await ackTurn(current);
        current = next;
        prompt = verdict.prompt;
        await showWriting(current);
        continue;
      }

      const failedKind = verdict.kind === "abandoned" ? "abandoned" : "failed";
      outcome = { ok: false, kind: failedKind, message: verdict.message };
    }

    const step = await failSite(current, outcome);

    await ackTurn(current);
    if (step.result) {
      return step.result;
    }

    current = step.next;
    prompt = current.job.prompt;
  }
}

/**
 * Viết một chương mới nhận từ Studio.
 * @param job - { chapterId, title, prompt }
 * @returns kết quả của driveWrite
 */
export async function writeStory(job) {
  const record = newWriteRecord(job);

  if (!(await isLoopRunning())) {
    return stopWrite();
  }

  await showWriting(record);

  return driveWrite(record, job.prompt);
}

/**
 * Tiếp tục việc viết đang chạy dở khi worker mới dậy.
 * @param record - bản ghi lưu trong storage (kind "write")
 * @returns kết quả của driveWrite
 */
export async function resumeWrite(record) {
  if (!(await isLoopRunning())) {
    return stopWrite();
  }

  await showWriting(record);

  return driveWrite(record, null);
}
