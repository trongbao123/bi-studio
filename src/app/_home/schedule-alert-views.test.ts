import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AlertId } from "@/lib/home/enums/AlertId.enum";
import { AlertLevel } from "@/lib/home/enums/AlertLevel.enum";
import { DayGap } from "@/lib/home/enums/DayGap.enum";
import { EventStatus } from "@/lib/home/enums/EventStatus.enum";
import type { HomeAlert } from "@/lib/home/home-alerts";
import type { WeekDay } from "@/lib/home/week-schedule";
import { AlertsView, AlertsErrorView } from "./alerts-view";
import { ScheduleErrorView, ScheduleView } from "./schedule-view";
import type { HomeSchedule } from "./load-schedule";

const DAY = (patch: Partial<WeekDay>): WeekDay => ({
  dayKey: "2026-12-21", weekday: "T2", dayOfMonth: 21, month: 12, year: 2026, isToday: false, events: [], gap: DayGap.None, missingChannels: [], ...patch,
});
const EVENT = { at: new Date("2026-12-21T12:00:00Z"), channel: "chuyen-doi", chapterNo: 30, title: "Đêm giao thừa", status: EventStatus.Scheduled, timeText: "19:00", isLate: false };
const SCHEDULE: HomeSchedule = {
  days: [
    DAY({ isToday: true, events: [EVENT, { ...EVENT, channel: "lich-su", timeText: "20:30", isLate: true, status: EventStatus.Pending }] }),
    DAY({ weekday: "T3", dayOfMonth: 22, gap: DayGap.MissingChannel, missingChannels: ["lich-su"], events: [EVENT] }),
    DAY({ weekday: "T4", dayOfMonth: 23, gap: DayGap.Empty, missingChannels: ["chuyen-doi", "lich-su"] }),
  ],
  rangeLabel: "Tuần 21 – 27/12/2026", weekOffset: 0, best: { time: "19:00", videos: 3, medianViews: 1000 },
  channelNames: { "chuyen-doi": "Chuyện Đời Lắng Đọng", "lich-su": "Sử Ký Kể Chuyện" },
};

describe("ScheduleView", () => {
  it("AC-14: nhãn tuần, mỗi ngày một dòng, hôm nay nổi, giờ + kênh + tên video", () => {
    const html = renderToStaticMarkup(createElement(ScheduleView, { data: SCHEDULE }));

    expect(html).toContain("Tuần 21 – 27/12/2026");
    expect(html).toContain('data-today="true"');
    expect(html).toContain("19:00");
    expect(html).toContain("Chuyện Đời Lắng Đọng");
    expect(html).toContain("Ch.30 · Đêm giao thừa");
  });

  it("AC-14: giờ trễ tô đỏ qua data-late; nút tuần trước/sau là liên kết ?tuan= đúng", () => {
    const html = renderToStaticMarkup(createElement(ScheduleView, { data: SCHEDULE }));

    expect(html).toContain('data-late="true"');
    expect(html).toContain('href="/?tuan=-1"');
    expect(html).toContain('href="/?tuan=1"');
    expect(html).toContain('aria-label="Tuần trước"');
  });

  it("AC-14: tuần 0 thì link tuần sau không dư tham số; ở mốc +4 / −8 nút tương ứng bị khoá", () => {
    const atMax = renderToStaticMarkup(createElement(ScheduleView, { data: { ...SCHEDULE, weekOffset: 4 } }));
    const atMin = renderToStaticMarkup(createElement(ScheduleView, { data: { ...SCHEDULE, weekOffset: -8 } }));

    expect(atMax).toMatch(/aria-disabled="true"[^>]*aria-label="Tuần sau"|aria-label="Tuần sau"[^>]*aria-disabled="true"/);
    expect(atMin).toMatch(/aria-disabled="true"[^>]*aria-label="Tuần trước"|aria-label="Tuần trước"[^>]*aria-disabled="true"/);
  });

  it("AC-15: ngày thiếu một kênh ghi 'Thiếu <kênh>', ngày trống ghi 'Trống' kèm link Xếp video", () => {
    const html = renderToStaticMarkup(createElement(ScheduleView, { data: SCHEDULE }));

    expect(html).toContain("Thiếu Sử Ký Kể Chuyện");
    expect(html).toContain("T4 trống");
    expect(html.match(/Xếp video/g)).toHaveLength(2);
  });

  it("AC-15: nhiều ngày trống gom thành MỘT dòng gọn 'T4, T6, CN trống' kèm một link Xếp video, không lặp từng ngày", () => {
    const days = [
      DAY({ isToday: true, events: [EVENT] }),
      DAY({ weekday: "T4", dayOfMonth: 23, gap: DayGap.Empty }),
      DAY({ weekday: "T5", dayOfMonth: 24, events: [EVENT] }),
      DAY({ weekday: "T6", dayOfMonth: 25, gap: DayGap.Empty }),
      DAY({ weekday: "CN", dayOfMonth: 27, gap: DayGap.Empty }),
    ];

    const html = renderToStaticMarkup(createElement(ScheduleView, { data: { ...SCHEDULE, days } }));

    expect(html).toContain("T4, T6, CN trống");
    expect(html.match(/Xếp video/g)).toHaveLength(1);
    expect(html).not.toContain("chưa hẹn video nào");
  });

  it("AC-16: giờ đẹp hiện khi có; không có thì ẩn hẳn", () => {
    const shown = renderToStaticMarkup(createElement(ScheduleView, { data: SCHEDULE }));
    const hidden = renderToStaticMarkup(createElement(ScheduleView, { data: { ...SCHEDULE, best: null } }));

    expect(shown).toContain("Giờ đẹp");
    expect(shown).toContain("19:00");
    expect(hidden).not.toContain("Giờ đẹp");
  });

  it("AC-18: lỗi lịch có role=alert", () => {
    expect(renderToStaticMarkup(createElement(ScheduleErrorView))).toContain('role="alert"');
  });
});

const ALERT: HomeAlert = { id: AlertId.ImageQuota, level: AlertLevel.Bad, title: "Hết lượt vẽ ảnh", body: "Video đang chờ ảnh sẽ dừng.", href: "/usage", fixLabel: "Xem hạn mức" };

describe("AlertsView", () => {
  it("AC-17: mỗi cảnh báo có tiêu đề, mô tả, liên kết xử lý; chip tóm tắt 'N lỗi'", () => {
    const html = renderToStaticMarkup(createElement(AlertsView, { alerts: [ALERT], summary: { level: AlertLevel.Bad, text: "1 lỗi" }, isChecking: false }));

    expect(html).toContain("Hết lượt vẽ ảnh");
    expect(html).toContain("Video đang chờ ảnh sẽ dừng.");
    expect(html).toContain('href="/usage"');
    expect(html).toContain("Xem hạn mức");
    expect(html).toContain("1 lỗi");
  });

  it("AC-17: không cảnh báo thì 'Mọi thứ ổn'; đang đọc hạn mức chậm thì ghi chú, không chặn", () => {
    const ok = renderToStaticMarkup(createElement(AlertsView, { alerts: [], summary: { level: AlertLevel.Ok, text: "Ổn" }, isChecking: false }));
    const checking = renderToStaticMarkup(createElement(AlertsView, { alerts: [ALERT], summary: { level: AlertLevel.Bad, text: "1 lỗi" }, isChecking: true }));

    expect(ok).toContain("Mọi thứ ổn");
    expect(checking).toContain("Đang kiểm tra hạn mức");
    expect(checking).toContain("Hết lượt vẽ ảnh");
  });

  it("AC-18: lỗi cảnh báo có role=alert", () => {
    expect(renderToStaticMarkup(createElement(AlertsErrorView))).toContain('role="alert"');
  });
});
