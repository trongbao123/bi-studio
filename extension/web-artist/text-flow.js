/**
 * Luồng việc chữ (tiêu đề, mô tả): mỗi lượt một chat ChatGPT mới, lượt sửa gửi tiếp trong chat đang mở,
 * gửi câu trả lời về Studio và làm lượt Studio giao tới khi xong. Việc dở lưu trong storage để worker bị tắt vẫn tiếp tục.
 */
import { clampMessage, writeSiteUrl } from "./lib.mjs";
import { interpretTextResult } from "./text-lib.mjs";
import { StopLoop, clearActive, ensureChatTab, isLoopRunning, keepAwakeSleep, openFreshChat, patchState, readSettings, studioCall, writeActive } from "./core.js";
import { awaitTurnOutcome } from "./write-flow.js";

/** Hạn chờ một lượt, dài hơn hạn của content script một chút. */
const WAIT_TEXT_TURN_MS = 13 * 60_000;

/** Số lần gửi câu trả lời khi lỗi mạng/máy chủ. */
const SUBMIT_TRIES = 3;
const SUBMIT_BACKOFF_MS = 5_000;

/** Kết quả khi chủ kênh bấm Dừng. */
const STOPPED = { ok: false, stopped: true, message: "Đã dừng" };

/**
 * Mở chat (mới, trừ lượt sửa) và giao prompt cho content script.
 * @param record - bản ghi việc chữ
 * @returns { turn, failure }
 */
async function beginTurn(record) {
  const { job } = record;
  let turn = { ...record, token: `t:${job.videoId}:${job.turnId}`, startedAt: Date.now() };
  try {
    const isContinuing = job.sameChat && record.tabId > 0;
    if (!isContinuing) {
      const settings = await readSettings();
      const url = writeSiteUrl("chatgpt", settings);
      const tabId = await ensureChatTab(url);
      await openFreshChat(tabId, url);
      turn = { ...turn, tabId };
    }

    await writeActive(turn);
    const message = { type: "text", token: turn.token, job: { prompt: job.prompt, turnId: job.turnId } };
    const ack = await chrome.tabs.sendMessage(turn.tabId, message);
    if (!ack?.ok) {
      return { turn, failure: { ok: false, kind: "failed", message: "Tab ChatGPT đang bận hoặc từ chối" } };
    }
  } catch (error) {
    return { turn, failure: { ok: false, kind: "failed", message: String(error?.message ?? error) } };
  }

  return { turn, failure: null };
}

/**
 * Gửi câu trả lời về Studio, thử lại khi lỗi mạng/máy chủ.
 * @param job - lượt đang làm
 * @param answer - nguyên văn câu trả lời
 * @returns kết quả của interpretTextResult
 */
async function submitAnswer(job, answer) {
  const body = { videoId: job.videoId, turnId: job.turnId, answer };
  let verdict = { kind: "retry", message: "" };
  for (let attempt = 0; attempt < SUBMIT_TRIES && verdict.kind === "retry"; attempt += 1) {
    if (attempt > 0) {
      await keepAwakeSleep(SUBMIT_BACKOFF_MS);
    }

    const { status, data } = await studioCall("/api/web-text/result", { json: body });
    verdict = interpretTextResult(status, data);
  }

  return verdict;
}

/**
 * Báo Studio lượt hỏng để trang video hiện lý do.
 * @param job - lượt đang làm
 * @param outcome - { kind, message }
 */
async function reportFailure(job, { kind, message }) {
  const body = { videoId: job.videoId, message: clampMessage(message), limit: kind === "limit" };
  await studioCall("/api/web-text/event", { json: body }).catch((error) => {
    if (error instanceof StopLoop) {
      throw error;
    }

    console.warn("BI Studio Web: không gửi được event chữ", error);
  });
}

/**
 * Đóng việc: xoá bản ghi dở và kết quả ở content script.
 * @param turn - lượt cuối
 */
async function closeTurn(turn) {
  await clearActive();
  await chrome.tabs.sendMessage(turn.tabId, { type: "ack", token: turn.token }).catch(() => null);
}

/**
 * Chạy việc tới khi xong, hỏng hoặc Studio bỏ.
 * @param start - bản ghi việc chữ
 * @param isResumed - true = lượt đã giao trước khi worker bị tắt, chỉ chờ kết quả
 * @returns { ok: true } | { ok: false, ... }
 */
async function driveText(start, isResumed) {
  let current = start;
  let needsSend = !isResumed;
  while (await isLoopRunning()) {
    await patchState({ work: "text", text: { videoId: current.job.videoId, title: current.job.title, step: current.job.step } });
    let outcome = null;
    if (needsSend) {
      const began = await beginTurn(current);
      current = began.turn;
      outcome = began.failure;
    }

    outcome = outcome ?? (await awaitTurnOutcome(current, WAIT_TEXT_TURN_MS));
    if (outcome.kind === "stopped") {
      break;
    }

    if (!outcome.ok) {
      await reportFailure(current.job, outcome);
      await closeTurn(current);

      return outcome;
    }

    const verdict = await submitAnswer(current.job, outcome.answer);
    if (verdict.kind === "retry") {
      return { ok: false, kind: "studio", message: verdict.message };
    }

    if (verdict.kind !== "job") {
      await closeTurn(current);
      const isDone = verdict.kind === "done";

      return isDone ? { ok: true } : { ok: false, abandoned: verdict.kind === "abandoned", kind: "failed", message: verdict.message };
    }

    await chrome.tabs.sendMessage(current.tabId, { type: "ack", token: current.token }).catch(() => null);
    current = { ...current, job: verdict.job };
    needsSend = true;
  }

  await clearActive();

  return STOPPED;
}

/**
 * Làm một việc chữ mới.
 * @param job - { videoId, turnId, step, title, prompt, sameChat }
 * @returns kết quả của driveText
 */
export async function runTextJob(job) {
  return driveText({ kind: "text", job, token: "", tabId: 0, startedAt: Date.now() }, false);
}

/**
 * Tiếp tục việc chữ đang dở khi worker mới dậy.
 * @param record - bản ghi trong storage
 * @returns kết quả của driveText
 */
export async function resumeText(record) {
  return driveText(record, true);
}
