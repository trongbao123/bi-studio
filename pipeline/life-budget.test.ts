import { afterEach, describe, expect, it, vi } from "vitest";
import { lifeBudgetExceeded, nextRenderAttempt, LIFE_RENDER_BUDGET_MINUTES, MAX_RENDER_ATTEMPTS } from "./life-budget";

const MS_PER_MINUTE = 60_000;

describe("nextRenderAttempt (VIEW-ENGINE AC-6, case 13/14)", () => {
  it("MAX_RENDER_ATTEMPTS là 3 và ngân sách mặc định 230 phút", () => {
    expect(MAX_RENDER_ATTEMPTS).toBe(3);
    expect(LIFE_RENDER_BUDGET_MINUTES).toBe(230);
  });

  it("case 13: lượt có tiến bộ (300→400 cảnh) không tính vào hạn 3 lượt, không bỏ", () => {
    expect(nextRenderAttempt({ attempt: 2, doneNow: 400, doneBefore: 300 })).toEqual({ attempt: 2, giveUp: false });
  });

  it("case 13: video đã ở lượt 3 mà vẫn nhích thêm cảnh thì không bị đánh failed", () => {
    expect(nextRenderAttempt({ attempt: 3, doneNow: 400, doneBefore: 300 })).toEqual({ attempt: 3, giveUp: false });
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
