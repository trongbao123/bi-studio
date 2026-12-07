import { afterEach, describe, expect, it, vi } from "vitest";
import { lifeBudgetExceeded, lifePassVerdict, lifeRenderStateOf, nextRenderAttempt, shouldDeferLifeClaim, LIFE_RENDER_BUDGET_MINUTES, MAX_RENDER_ATTEMPTS } from "./life-budget";

const MS_PER_MINUTE = 60_000;

describe("nextRenderAttempt (VIEW-ENGINE AC-6, case 13/14)", () => {
  it("MAX_RENDER_ATTEMPTS là 3 và ngân sách mặc định 230 phút", () => {
    expect(MAX_RENDER_ATTEMPTS).toBe(3);
    expect(LIFE_RENDER_BUDGET_MINUTES).toBe(230);
  });

  it("case 13: lượt có tiến bộ (300→400 cảnh) không tính vào hạn 3 lượt, không bỏ", () => {
    expect(nextRenderAttempt({ attempt: 2, doneNow: 400, doneBefore: 300 })).toEqual({ attempt: 1, giveUp: false });
  });

  it("case 13: video đã ở lượt 3 mà vẫn nhích thêm cảnh thì không bị đánh failed", () => {
    expect(nextRenderAttempt({ attempt: 3, doneNow: 400, doneBefore: 300 })).toEqual({ attempt: 1, giveUp: false });
  });

  it("lượt không nhích thêm cảnh nào thì tăng số lượt, chưa bỏ", () => {
    expect(nextRenderAttempt({ attempt: 1, doneNow: 300, doneBefore: 300 })).toEqual({ attempt: 2, giveUp: false });
  });

  it("lượt thứ 2 không tiến bộ vẫn chưa bỏ (còn lượt 3)", () => {
    expect(nextRenderAttempt({ attempt: 2, doneNow: 300, doneBefore: 300 })).toEqual({ attempt: 3, giveUp: false });
  });

  it("case 14: hết 3 lượt không tiến bộ (300→300) thì bỏ", () => {
    expect(nextRenderAttempt({ attempt: 3, doneNow: 300, doneBefore: 300 })).toEqual({ attempt: 4, giveUp: true });
  });

  it("case 20: lượt dựng lùi (cache mất, ít cảnh hơn lượt trước) tính như không tiến bộ", () => {
    expect(nextRenderAttempt({ attempt: 1, doneNow: 250, doneBefore: 300 })).toEqual({ attempt: 2, giveUp: false });
    expect(nextRenderAttempt({ attempt: 3, doneNow: 250, doneBefore: 300 })).toEqual({ attempt: 4, giveUp: true });
  });
});

describe("lifeBudgetExceeded (VIEW-ENGINE AC-6)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("quá ngân sách phút thì dừng, chưa tới thì tiếp tục", () => {
    expect(lifeBudgetExceeded(0, 231 * MS_PER_MINUTE)).toBe(true);
    expect(lifeBudgetExceeded(0, 229 * MS_PER_MINUTE)).toBe(false);
  });

  it("tính từ startedAt chứ không từ 0", () => {
    const startedAt = 10_000_000;
    expect(lifeBudgetExceeded(startedAt, startedAt + 229 * MS_PER_MINUTE)).toBe(false);
    expect(lifeBudgetExceeded(startedAt, startedAt + 231 * MS_PER_MINUTE)).toBe(true);
  });

  it("budgetMinutes tuỳ chọn ghi đè mặc định", () => {
    expect(lifeBudgetExceeded(0, 11 * MS_PER_MINUTE, 10)).toBe(true);
    expect(lifeBudgetExceeded(0, 9 * MS_PER_MINUTE, 10)).toBe(false);
  });

  it.each([["abc"], [""], ["-5"]])("case 15: LIFE_RENDER_BUDGET_MINUTES = %j → dùng mặc định 230", async (raw) => {
    vi.stubEnv("LIFE_RENDER_BUDGET_MINUTES", raw);
    vi.resetModules();
    const budget = await import("./life-budget");
    expect(budget.LIFE_RENDER_BUDGET_MINUTES).toBe(230);
    expect(budget.lifeBudgetExceeded(0, 229 * MS_PER_MINUTE)).toBe(false);
    expect(budget.lifeBudgetExceeded(0, 231 * MS_PER_MINUTE)).toBe(true);
  });

  it("giá trị hợp lệ trong biến môi trường được dùng", async () => {
    vi.stubEnv("LIFE_RENDER_BUDGET_MINUTES", "120");
    vi.resetModules();
    const budget = await import("./life-budget");
    expect(budget.LIFE_RENDER_BUDGET_MINUTES).toBe(120);
    expect(budget.lifeBudgetExceeded(0, 121 * MS_PER_MINUTE)).toBe(true);
    expect(budget.lifeBudgetExceeded(0, 119 * MS_PER_MINUTE)).toBe(false);
  });
});

describe("mốc ngân sách là ĐẦU TIẾN TRÌNH (VIEW-ENGINE AC-6, case 24)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("case 24: job daily đã chạy 230 phút trước khi claim video → hết ngân sách ngay, không chờ thêm", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T00:00:00Z"));
    vi.resetModules();
    const budget = await import("./life-budget");
    vi.setSystemTime(new Date("2026-12-07T03:50:30Z"));
    expect(budget.lifeBudgetExceeded(budget.RENDER_PROCESS_STARTED_AT, Date.now())).toBe(true);
  });

  it("job vừa chạy 100 phút vẫn còn ngân sách", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T00:00:00Z"));
    vi.resetModules();
    const budget = await import("./life-budget");
    vi.setSystemTime(new Date("2026-12-07T01:40:00Z"));
    expect(budget.lifeBudgetExceeded(budget.RENDER_PROCESS_STARTED_AT, Date.now())).toBe(false);
  });
});

describe("lifeRenderStateOf — bộ đếm lượt chỉ có nghĩa giữa các lượt-kế-vì-ngân-sách (VIEW-ENGINE AC-6, case 25)", () => {
  it("case 25: meta còn renderAttempt=3 nhưng KHÔNG có dấu dừng vì ngân sách (đã xong/QC trả/dựng tay) → về lượt 1, 0 cảnh", () => {
    expect(lifeRenderStateOf({ renderAttempt: 3, renderDoneScenes: 300 })).toEqual({ attempt: 1, doneBefore: 0 });
    expect(lifeRenderStateOf({ renderAttempt: 3, renderDoneScenes: 300, renderPauseKind: null })).toEqual({ attempt: 1, doneBefore: 0 });
  });

  it("dấu 'budget' còn thì giữ bộ đếm của lượt trước", () => {
    expect(lifeRenderStateOf({ renderAttempt: 3, renderDoneScenes: 300, renderPauseKind: "budget" })).toEqual({ attempt: 3, doneBefore: 300 });
  });

  it("meta null / sai kiểu → lượt 1", () => {
    expect(lifeRenderStateOf(null)).toEqual({ attempt: 1, doneBefore: 0 });
    expect(lifeRenderStateOf("x")).toEqual({ attempt: 1, doneBefore: 0 });
  });
});

describe("lifePassVerdict (case 25)", () => {
  it("dừng vì ngân sách còn tiến bộ → ghi dấu 'budget' + bộ đếm để lượt kế đọc", () => {
    expect(lifePassVerdict({ done: 400, before: { attempt: 2, doneBefore: 300 } })).toEqual({
      giveUp: false, metaPatch: { renderPauseKind: "budget", renderAttempt: 1, renderDoneScenes: 400 },
    });
  });

  it("bỏ cuộc → xoá dấu để dựng tay sau đó bắt đầu lượt 1, không failed oan lần nữa", () => {
    expect(lifePassVerdict({ done: 300, before: { attempt: 3, doneBefore: 300 } })).toEqual({
      giveUp: true, metaPatch: { renderPauseKind: null, renderAttempt: 4, renderDoneScenes: 300 },
    });
  });
});

describe("nextRenderAttempt đếm lượt LIÊN TIẾP không tiến bộ (VIEW-ENGINE AC-6, case 29)", () => {
  it("case 29: không tiến bộ → tiến bộ → không tiến bộ ⇒ attempt 2, chưa giveUp", () => {
    const first = nextRenderAttempt({ attempt: 1, doneNow: 0, doneBefore: 0 });
    expect(first).toEqual({ attempt: 2, giveUp: false });
    const second = nextRenderAttempt({ attempt: first.attempt, doneNow: 100, doneBefore: 0 });
    expect(second).toEqual({ attempt: 1, giveUp: false });
    expect(nextRenderAttempt({ attempt: second.attempt, doneNow: 100, doneBefore: 100 })).toEqual({ attempt: 2, giveUp: false });
  });
});

describe("shouldDeferLifeClaim (VIEW-ENGINE AC-6, case 28) — không claim video chuyện đời khi ngân sách tiến trình đã cạn", () => {
  const startedAt = 1_000_000;
  const spent = startedAt + 231 * MS_PER_MINUTE;
  const fresh = startedAt + 10 * MS_PER_MINUTE;

  it("case 28: chuyện đời + ngân sách đã cạn → hoãn, để video giữ queued (không TTS/đạo diễn, không tăng attempt)", () => {
    expect(shouldDeferLifeClaim({ life: true, startedAt, now: spent })).toBe(true);
  });

  it("chuyện đời còn ngân sách → claim bình thường", () => {
    expect(shouldDeferLifeClaim({ life: true, startedAt, now: fresh })).toBe(false);
  });

  it("không phải chuyện đời (lịch sử/kênh khác có ngân sách riêng) → không bao giờ hoãn", () => {
    expect(shouldDeferLifeClaim({ life: false, startedAt, now: spent })).toBe(false);
  });
});
