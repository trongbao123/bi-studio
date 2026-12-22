import { describe, expect, it } from "vitest";
import type { LimitRow, LimitWindow } from "@/lib/limits";
import { QuotaTone } from "./enums/QuotaTone.enum";
import { QUOTA_NEAR_EXHAUSTED_AT, gpuHoursLeftText, isQuotaAlarm, nearEmptyAlerts, quotaSummaryCards, quotaTone } from "./quota-tone";

/** Cửa sổ hạn mức giả với phần trăm đã dùng cho trước. */
function windowOf(percent: number | null, overrides: Partial<LimitWindow> = {}): LimitWindow {
  return { label: "Hôm nay", used: percent, total: percent === null ? null : 100, percent, unit: "giờ", resetsAt: null, ...overrides };
}

/** Hàng hạn mức giả. */
function rowOf(id: string, windows: LimitWindow[], name = id): LimitRow {
  return { id, name, brand: "claude", source: "api", windows, note: null, asOf: null };
}

describe("AC-3 phân mức hạn mức", () => {
  it("giữ ngưỡng chủ kênh chốt là 90", () => {
    expect(QUOTA_NEAR_EXHAUSTED_AT).toBe(90);
  });

  it.each([[89, QuotaTone.Ok], [90, QuotaTone.NearlyOut], [99, QuotaTone.NearlyOut], [100, QuotaTone.Out], [null, QuotaTone.Unknown]])("%s%%", (percent, tone) => {
    expect(quotaTone(percent)).toBe(tone);
  });
});

describe("AC-4 bốn thẻ tóm tắt", () => {
  const resetAt = "2026-12-27T00:00:00.000Z";
  const rows = [
    rowOf("kaggle", [windowOf(90, { used: 27, total: 30, resetsAt: resetAt })], "Kaggle GPU"),
    rowOf("vidiq", [windowOf(null, { used: null, total: null })], "vidIQ"),
    rowOf("chatgpt-image", [windowOf(100, { used: 36, total: 36, unit: "ảnh" })], "Vẽ ảnh"),
    rowOf("claude-plan", [windowOf(46, { used: 46, total: 100, unit: "%" }), windowOf(31)], "Claude"),
  ];
  const cards = quotaSummaryCards(rows);

  it("AC-4 đủ 4 thẻ theo thứ tự GPU, vidIQ, Vẽ ảnh, Claude", () => {
    expect(cards.map(card => card.id)).toEqual(["kaggle", "vidiq", "chatgpt-image", "claude-plan"]);
  });

  it("AC-4 mức theo AC-3, lấy cửa sổ cao nhất của hàng", () => {
    expect(cards.map(card => card.tone)).toEqual([QuotaTone.NearlyOut, QuotaTone.Unknown, QuotaTone.Out, QuotaTone.Ok]);
    expect(cards[3].percent).toBe(46);
  });

  it("AC-4 thiếu số hiện dấu gạch, không bịa số hay mốc đặt lại", () => {
    expect(cards[1].amountText).toBe("—");
    expect(cards[1].resetsAt).toBeNull();
    expect(cards[0].amountText).toBe("27 / 30 giờ");
    expect(cards[0].resetsAt).toBe(resetAt);
  });

  it("AC-4 hàng không có trong dữ liệu vẫn có thẻ không có số", () => {
    const empty = quotaSummaryCards([]);

    expect(empty).toHaveLength(4);
    expect(empty.every(card => card.tone === QuotaTone.Unknown && card.amountText === "—")).toBe(true);
  });
});

describe("AC-5 mục Cần để ý", () => {
  it("chỉ 4 nguồn chính từ 90% trở lên, theo thứ tự đã cho", () => {
    const alerts = nearEmptyAlerts([rowOf("kaggle", [windowOf(95)], "A"), rowOf("vidiq", [windowOf(89)], "B"), rowOf("claude-plan", [windowOf(null)], "C"), rowOf("chatgpt-image", [windowOf(100)], "D")]);

    expect(alerts.map(alert => alert.name)).toEqual(["A", "D"]);
    expect(alerts.map(alert => alert.tone)).toEqual([QuotaTone.NearlyOut, QuotaTone.Out]);
  });

  it("nguồn ngoài 4 thẻ (Gemini miễn phí, YouTube...) không vào Cần để ý", () => {
    expect(nearEmptyAlerts([rowOf("gemini-free", [windowOf(99)]), rowOf("youtube", [windowOf(100)])])).toEqual([]);
  });

  it("rỗng khi mọi nguồn ổn", () => {
    expect(nearEmptyAlerts([rowOf("kaggle", [windowOf(10)])])).toEqual([]);
  });
});

describe("AC-10 báo động GPU cùng ngưỡng", () => {
  it.each([[89.9, false], [90, true], [100, true], [null, false]])("%s%%", (percent, alarm) => {
    expect(isQuotaAlarm(percent)).toBe(alarm);
  });
});

describe("AC-5 giờ GPU còn lại", () => {
  it("còn bao nhiêu giờ theo tổng trừ đã dùng", () => {
    expect(gpuHoursLeftText([rowOf("kaggle", [windowOf(90, { used: 27, total: 30 })])])).toBe("3 giờ");
  });

  it("thiếu số hoặc không có hàng thì dấu gạch", () => {
    expect(gpuHoursLeftText([rowOf("kaggle", [windowOf(null)])])).toBe("—");
    expect(gpuHoursLeftText([])).toBe("—");
  });
});
