import { describe, expect, it } from "vitest";
import { AlertId } from "./enums/AlertId.enum";
import { AlertLevel } from "./enums/AlertLevel.enum";
import { LimitFlagLevel } from "./enums/LimitFlagLevel.enum";
import { buildHomeAlerts, summarizeAlerts, type HomeAlertInput } from "./home-alerts";
import { HOUR_MS, NOW } from "./__tests__/fixtures";

const HEALTHY: HomeAlertInput = {
  nowMs: NOW.getTime(), snapshotAtMs: NOW.getTime() - 2 * HOUR_MS, reconnectChannels: [], isImageQuotaExhausted: false, exhaustedAiSources: [], limits: [],
};
const withInput = (patch: Partial<HomeAlertInput>): HomeAlertInput => ({ ...HEALTHY, ...patch });
const ids = (alerts: ReturnType<typeof buildHomeAlerts>) => alerts.map((alert) => alert.id);

describe("buildHomeAlerts", () => {
  it("AC-17: mọi thứ ổn thì không có cảnh báo", () => {
    expect(buildHomeAlerts(HEALTHY)).toEqual([]);
  });

  it("AC-17: snapshot cũ quá 26 giờ mới cảnh báo; đúng 26 giờ chưa", () => {
    const exactly = withInput({ snapshotAtMs: NOW.getTime() - 26 * HOUR_MS });
    const over = withInput({ snapshotAtMs: NOW.getTime() - 26 * HOUR_MS - 1 });

    expect(buildHomeAlerts(exactly)).toEqual([]);
    expect(ids(buildHomeAlerts(over))).toEqual([AlertId.StaleSnapshot]);
  });

  it("AC-17: chưa từng đồng bộ cũng là cảnh báo snapshot", () => {
    expect(ids(buildHomeAlerts(withInput({ snapshotAtMs: null })))).toEqual([AlertId.StaleSnapshot]);
  });

  it("AC-17: thứ tự snapshot → kết nối lại → ảnh → nguồn AI → Kaggle/vidIQ, link đích đúng trang", () => {
    const alerts = buildHomeAlerts(withInput({
      snapshotAtMs: null, reconnectChannels: ["Sử Ký Kể Chuyện"], isImageQuotaExhausted: true, exhaustedAiSources: ["Claude"],
      limits: [{ id: "kaggle", label: "Kaggle GPU", level: LimitFlagLevel.Danger, detail: "Đã dùng 92%" }],
    }));

    expect(ids(alerts)).toEqual([AlertId.StaleSnapshot, AlertId.Reconnect, AlertId.ImageQuota, AlertId.AiSource, AlertId.Kaggle]);
    expect(alerts.find((alert) => alert.id === AlertId.ImageQuota)?.href).toBe("/usage");
    expect(alerts.find((alert) => alert.id === AlertId.AiSource)?.href).toBe("/studio/ai");
    expect(alerts.find((alert) => alert.id === AlertId.Reconnect)?.body).toContain("Sử Ký Kể Chuyện");
  });

  it("AC-17: Kaggle/vidIQ chỉ cảnh báo khi mức warn hoặc danger; danger là lỗi, warn là cần xem", () => {
    const alerts = buildHomeAlerts(withInput({
      limits: [
        { id: "kaggle", label: "Kaggle GPU", level: LimitFlagLevel.Ok, detail: "Đã dùng 10%" },
        { id: "vidiq", label: "vidIQ", level: LimitFlagLevel.Warn, detail: "Đã dùng 70%" },
      ],
    }));

    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ id: AlertId.Vidiq, level: AlertLevel.Warn });
  });

  it("AC-17: tối đa 5 cảnh báo, giữ thứ tự ưu tiên", () => {
    const alerts = buildHomeAlerts(withInput({
      snapshotAtMs: null, reconnectChannels: ["A", "B"], isImageQuotaExhausted: true, exhaustedAiSources: ["Claude"],
      limits: [{ id: "kaggle", label: "Kaggle", level: LimitFlagLevel.Danger, detail: "x" }, { id: "vidiq", label: "vidIQ", level: LimitFlagLevel.Danger, detail: "y" }],
    }));

    expect(alerts).toHaveLength(5);
    expect(ids(alerts)[4]).toBe(AlertId.Kaggle);
  });
});

describe("summarizeAlerts", () => {
  it("AC-17: có lỗi thì chip 'N lỗi', chỉ có cần xem thì 'N cần xem', không có thì 'Ổn'", () => {
    const bad = buildHomeAlerts(withInput({ reconnectChannels: ["A"], exhaustedAiSources: ["Claude"] }));
    const warnOnly = buildHomeAlerts(withInput({ exhaustedAiSources: ["Claude"] }));

    expect(summarizeAlerts(bad)).toEqual({ level: AlertLevel.Bad, text: "1 lỗi" });
    expect(summarizeAlerts(warnOnly)).toEqual({ level: AlertLevel.Warn, text: "1 cần xem" });
    expect(summarizeAlerts([])).toEqual({ level: AlertLevel.Ok, text: "Ổn" });
  });
});
