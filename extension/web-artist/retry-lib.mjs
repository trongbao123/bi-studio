/** Đầu câu báo dừng vì Studio lỗi; bản cũ chỉ lưu câu này nên dùng nó để nhận ra trạng thái kẹt cần tự hồi phục. */
export const STUDIO_ERROR_PREFIX = "Studio lỗi, đã thử";

/** Câu báo hết phiên Studio; bản cũ chỉ lưu câu này nên cũng dùng nó để nhận ra trạng thái kẹt. */
export const LOGIN_REQUIRED_MESSAGE = "Đăng nhập Studio trước";

const RETRY_BASE_MS = 3 * 60_000;

const RETRY_MAX_MS = 30 * 60_000;

const ALARM_PHASE_SLACK_MS = 60_000;

/**
 * Lịch tự thử lại khi vòng lặp dừng: lỗi tạm thì giãn gấp đôi tới trần, lỗi cần người thì không hẹn.
 * @param input - { isRetryable, isSteady, retryCount, now }: lỗi có tự qua được không, có giữ nhịp đều không, số lần đã hẹn liên tiếp, Date.now()
 * @returns { retryAt, retryCount } — retryAt 0 là không tự chạy lại
 */
export function planRetry({ isRetryable, isSteady = false, retryCount, now }) {
  if (!isRetryable) {
    return { retryAt: 0, retryCount: 0 };
  }

  const attempts = Number(retryCount ?? 0);
  if (isSteady) {
    return { retryAt: now + RETRY_BASE_MS, retryCount: attempts };
  }

  const doubledMs = RETRY_BASE_MS * 2 ** attempts;
  const delayMs = Math.min(RETRY_MAX_MS, doubledMs);

  return { retryAt: now + delayMs, retryCount: attempts + 1 };
}

/**
 * Phần trạng thái về thử lại ghi khi bắt đầu chạy: người bấm Bắt đầu thì đếm lại từ đầu, tự chạy thì giữ để giãn cách tiếp tục tăng.
 * @param input - { isManual }: có phải người bấm không
 * @returns phần trạng thái cần ghi
 */
export function startRetryPatch({ isManual }) {
  const base = { serverFailures: 0, retryAt: 0 };

  return isManual ? { ...base, retryCount: 0, uploadFailures: 0 } : base;
}

/** Trạng thái kẹt do bản cũ ghi: lỗi Studio không có `retryAt`, lỗi đăng nhập thì bản 0.3.1 ghi `retryAt: 0`. */
function isLegacyStudioError(state) {
  const message = String(state.lastError ?? "");
  if (message === LOGIN_REQUIRED_MESSAGE) {
    return !state.retryAt;
  }

  return state.retryAt === undefined && message.startsWith(STUDIO_ERROR_PREFIX);
}

function isRetryDue({ state, now }) {
  if (isLegacyStudioError(state)) {
    return true;
  }

  const retryAt = Number(state.retryAt ?? 0);
  const isScheduled = retryAt > 0;
  const isTimeReached = now >= retryAt - ALARM_PHASE_SLACK_MS;

  return isScheduled && isTimeReached;
}

/**
 * Alarm canh hoặc lúc mở Chrome có được tự chạy không.
 * @param input - { state, isLooping, now }
 * @returns false khi người bấm Dừng, lỗi cần người, chưa tới giờ thử lại, hoặc vòng lặp đang chạy
 */
export function shouldAutoStart({ state, isLooping, now }) {
  if (state.stoppedByUser) {
    return false;
  }

  if (state.status === "error") {
    return isRetryDue({ state, now });
  }

  const isBusy = state.status === "running" && isLooping;

  return !isBusy;
}

/**
 * Dòng popup cho biết extension đang tự đợi hay cần người làm gì.
 * @param state - trạng thái extension
 * @returns dòng chữ, rỗng khi không dừng vì lỗi
 */
export function retryNoticeOf(state) {
  const isStoppedByError = state.status === "error" && !state.stoppedByUser;
  if (!isStoppedByError) {
    return "";
  }

  if (state.lastError === LOGIN_REQUIRED_MESSAGE) {
    return "Mở Studio trên Chrome này rồi đăng nhập, trong 3 phút sẽ tự chạy tiếp.";
  }

  if (Number(state.retryAt) > 0) {
    const retryTime = new Date(state.retryAt);
    const clock = retryTime.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });

    return `Đang đợi, tự thử lại lúc khoảng ${clock} (lần ${state.retryCount}). Không cần bấm gì.`;
  }

  return isLegacyStudioError(state) ? "Sẽ tự thử lại trong ít phút." : "Cần bạn xử lý lỗi bên dưới rồi bấm Bắt đầu.";
}
