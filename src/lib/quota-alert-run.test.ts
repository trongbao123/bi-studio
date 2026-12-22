import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LimitRow } from "@/lib/limits";

const { readPref, readLastDay, writeLastDay, loadRows, notify } = vi.hoisted(() => ({
  readPref: vi.fn(), readLastDay: vi.fn(), writeLastDay: vi.fn(), loadRows: vi.fn(), notify: vi.fn(),
}));

vi.mock("@/lib/quota-alert-store", () => ({ readQuotaAlertPref: readPref, readQuotaAlertLastDay: readLastDay, writeQuotaAlertLastDay: writeLastDay }));
vi.mock("@/lib/cached", () => ({ cachedLimits: loadRows }));
vi.mock("@/lib/notify", () => ({ notifyDelivered: notify }));

import { runQuotaAlert } from "./quota-alert-run";

/** Hàng hạn mức giả đã dùng một phần trăm. */
function rowAt(percent: number): LimitRow {
  return { id: "kaggle", name: "GPU Kaggle", brand: "kaggle", source: "api", windows: [{ label: "Tuần này", used: percent, total: 100, percent, unit: "giờ", resetsAt: null }], note: null, asOf: null };
}

beforeEach(() => {
  vi.resetAllMocks();
  readPref.mockResolvedValue(true);
  readLastDay.mockResolvedValue(null);
  loadRows.mockResolvedValue([rowAt(95)]);
  notify.mockResolvedValue(true);
});

describe("AC-7 runQuotaAlert nối cron daily", () => {
  it("AC-7 gửi đúng một tin rồi ghi ngày đã báo", async () => {
    await runQuotaAlert(new Date("2026-12-22T01:00:00Z"));

    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0][0]).toContain("GPU Kaggle");
    expect(writeLastDay).toHaveBeenCalledTimes(1);
  });

  it("AC-7 tuỳ chọn tắt thì không đọc hạn mức, không gửi", async () => {
    readPref.mockResolvedValue(false);

    await runQuotaAlert(new Date("2026-12-22T01:00:00Z"));

    expect(loadRows).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it("AC-7 gửi tin không tới được thì không ghi ngày đã báo để lần sau thử lại", async () => {
    notify.mockResolvedValue(false);

    await runQuotaAlert(new Date("2026-12-22T01:00:00Z"));

    expect(writeLastDay).not.toHaveBeenCalled();
  });

  it("AC-7 lỗi đọc hạn mức không ném ra làm hỏng cron", async () => {
    loadRows.mockRejectedValue(new Error("boom"));

    await expect(runQuotaAlert(new Date("2026-12-22T01:00:00Z"))).resolves.toBeUndefined();
    expect(notify).not.toHaveBeenCalled();
  });

  it("AC-7 Telegram thiếu nhưng push đã tới (notifyDelivered true) thì vẫn ghi ngày đã báo", async () => {
    notify.mockResolvedValue(true);

    await runQuotaAlert(new Date("2026-12-22T01:00:00Z"));

    expect(writeLastDay).toHaveBeenCalledWith("2026-12-22");
  });

  it("AC-7 đọc hạn mức treo quá hạn thì bỏ qua, không treo cron", async () => {
    loadRows.mockReturnValue(new Promise(() => {}));

    await expect(runQuotaAlert(new Date("2026-12-22T01:00:00Z"), 30)).resolves.toBeUndefined();
    expect(notify).not.toHaveBeenCalled();
  });
});
