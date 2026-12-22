import { describe, expect, it } from "vitest";
import { QuotaTone } from "./enums/QuotaTone.enum";
import { parseQuotaAlertPref, quotaAlertToSend } from "./quota-alert";
import type { QuotaAlert } from "./quota-tone";

/** Cảnh báo giả cho một nguồn. */
function alertOf(name: string, percent: number): QuotaAlert {
  return { id: name, name, percent, tone: percent >= 100 ? QuotaTone.Out : QuotaTone.NearlyOut };
}

describe("AC-6 tuỳ chọn Hạn mức sắp cạn mặc định tắt", () => {
  it.each([[undefined, false], [null, false], [false, false], ["true", false], [1, false], [{ enabled: true }, false], [true, true]])("giá trị lưu %j", (raw, enabled) => {
    expect(parseQuotaAlertPref(raw)).toBe(enabled);
  });
});

describe("AC-7 quyết định gửi thông báo sắp cạn", () => {
  const alerts = [alertOf("GPU Kaggle", 93), alertOf("Vẽ ảnh", 100)];

  it("AC-7 bật, có nguồn, chưa báo hôm nay thì gửi một tin kể tên các nguồn", () => {
    const message = quotaAlertToSend({ enabled: true, alerts, lastNotifiedDay: "2026-12-21", today: "2026-12-22" });

    expect(message).toContain("GPU Kaggle");
    expect(message).toContain("Vẽ ảnh");
    expect(message).toContain("93%");
  });

  it("AC-7 tắt thì không gửi", () => {
    expect(quotaAlertToSend({ enabled: false, alerts, lastNotifiedDay: null, today: "2026-12-22" })).toBeNull();
  });

  it("AC-7 đã báo hôm nay thì không gửi lại", () => {
    expect(quotaAlertToSend({ enabled: true, alerts, lastNotifiedDay: "2026-12-22", today: "2026-12-22" })).toBeNull();
  });

  it("AC-7 không nguồn nào sắp cạn thì không gửi", () => {
    expect(quotaAlertToSend({ enabled: true, alerts: [], lastNotifiedDay: null, today: "2026-12-22" })).toBeNull();
  });
});
