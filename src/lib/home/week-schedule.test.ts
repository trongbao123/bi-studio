import { describe, expect, it } from "vitest";
import { DayGap } from "./enums/DayGap.enum";
import { EventStatus } from "./enums/EventStatus.enum";
import { NOW } from "./__tests__/fixtures";
import { clampWeekOffset, eventStatusOf, weekBounds, weekRangeLabel, weekSchedule, type WeekEventInput } from "./week-schedule";

const CHANNELS = ["chuyen-doi", "lich-su"];

const eventAt = (iso: string, channel: string, status: EventStatus = EventStatus.Scheduled, chapterNo = 1): WeekEventInput =>
  ({ at: new Date(iso), channel, chapterNo, title: `Chương ${chapterNo}`, status });

describe("weekSchedule", () => {
  it("AC-14: bảy ngày Thứ Hai → Chủ Nhật theo giờ VN, hôm nay được đánh dấu", () => {
    const days = weekSchedule({ events: [], now: NOW, weekOffset: 0, channels: CHANNELS });

    expect(days.map((day) => day.weekday)).toEqual(["T2", "T3", "T4", "T5", "T6", "T7", "CN"]);
    expect(days.map((day) => day.dayOfMonth)).toEqual([21, 22, 23, 24, 25, 26, 27]);
    expect(days.map((day) => day.isToday)).toEqual([true, false, false, false, false, false, false]);
  });

  it("AC-14: Chủ Nhật 23:59 VN thuộc tuần này, Thứ Hai 00:00 VN thuộc tuần sau", () => {
    const sundayLate = eventAt("2026-12-27T16:59:00Z", "lich-su");
    const mondayEarly = eventAt("2026-12-27T17:00:00Z", "lich-su");

    const thisWeek = weekSchedule({ events: [sundayLate, mondayEarly], now: NOW, weekOffset: 0, channels: CHANNELS });
    const nextWeek = weekSchedule({ events: [sundayLate, mondayEarly], now: NOW, weekOffset: 1, channels: CHANNELS });

    expect(thisWeek[6]?.events).toHaveLength(1);
    expect(nextWeek[0]?.events).toHaveLength(1);
    expect(nextWeek[0]?.dayOfMonth).toBe(28);
  });

  it("AC-14: hôm nay là Chủ Nhật vẫn thuộc tuần bắt đầu từ Thứ Hai trước đó", () => {
    const sunday = new Date("2026-12-27T05:00:00Z");

    const days = weekSchedule({ events: [], now: sunday, weekOffset: 0, channels: CHANNELS });

    expect(days[0]?.dayOfMonth).toBe(21);
    expect(days[6]?.isToday).toBe(true);
  });

  it("AC-14: giờ đăng xếp tăng dần, hiện giờ VN, chương quá giờ mà chưa lên YouTube là trễ", () => {
    const evening = eventAt("2026-12-21T12:00:00Z", "chuyen-doi", EventStatus.Pending, 2);
    const noon = eventAt("2026-12-21T05:00:00Z", "lich-su", EventStatus.Pending, 1);

    const [today] = weekSchedule({ events: [evening, noon], now: NOW, weekOffset: 0, channels: CHANNELS });

    expect(today?.events.map((event) => event.timeText)).toEqual(["12:00", "19:00"]);
    expect(today?.events.map((event) => event.isLate)).toEqual([true, true]);
  });

  it("AC-14: đã đăng hoặc hẹn giờ trong tương lai thì không bị coi là trễ", () => {
    const published = eventAt("2026-12-21T05:00:00Z", "lich-su", EventStatus.Published);
    const future = eventAt("2026-12-21T14:00:00Z", "chuyen-doi", EventStatus.Scheduled);

    const [today] = weekSchedule({ events: [published, future], now: NOW, weekOffset: 0, channels: CHANNELS });

    expect(today?.events.map((event) => event.isLate)).toEqual([false, false]);
  });

  it("AC-15: hôm nay và ngày tới: trống hoàn toàn → Empty; thiếu một kênh → MissingChannel kèm kênh thiếu; đủ → None", () => {
    const todayBoth = [eventAt("2026-12-21T05:00:00Z", "lich-su"), eventAt("2026-12-21T12:00:00Z", "chuyen-doi")];
    const tuesdayOne = [eventAt("2026-12-22T12:00:00Z", "chuyen-doi")];

    const days = weekSchedule({ events: [...todayBoth, ...tuesdayOne], now: NOW, weekOffset: 0, channels: CHANNELS });

    expect(days[0]?.gap).toBe(DayGap.None);
    expect(days[1]?.gap).toBe(DayGap.MissingChannel);
    expect(days[1]?.missingChannels).toEqual(["lich-su"]);
    expect(days[2]?.gap).toBe(DayGap.Empty);
  });

  it("AC-15: ngày đã qua không bao giờ đánh dấu trống", () => {
    const wednesday = new Date("2026-12-23T05:00:00Z");

    const days = weekSchedule({ events: [], now: wednesday, weekOffset: 0, channels: CHANNELS });

    expect(days.slice(0, 2).map((day) => day.gap)).toEqual([DayGap.None, DayGap.None]);
    expect(days[2]?.gap).toBe(DayGap.Empty);
  });

  it("AC-15: tuần trước toàn bộ ngày là quá khứ nên không có ngày trống; tuần sau toàn bộ là tương lai", () => {
    const lastWeek = weekSchedule({ events: [], now: NOW, weekOffset: -1, channels: CHANNELS });
    const nextWeek = weekSchedule({ events: [], now: NOW, weekOffset: 1, channels: CHANNELS });

    expect(lastWeek.every((day) => day.gap === DayGap.None)).toBe(true);
    expect(nextWeek.every((day) => day.gap === DayGap.Empty)).toBe(true);
  });
});

describe("clampWeekOffset", () => {
  it("AC-14: đọc số nguyên, kẹp −8…+4", () => {
    expect(clampWeekOffset("2")).toBe(2);
    expect(clampWeekOffset("-3")).toBe(-3);
    expect(clampWeekOffset("99")).toBe(4);
    expect(clampWeekOffset("-99")).toBe(-8);
  });

  it("AC-14: giá trị sai hoặc thiếu về 0", () => {
    expect(clampWeekOffset(undefined)).toBe(0);
    expect(clampWeekOffset("abc")).toBe(0);
    expect(clampWeekOffset("1.5")).toBe(0);
    expect(clampWeekOffset("")).toBe(0);
  });
});

describe("weekBounds / weekRangeLabel / eventStatusOf", () => {
  it("AC-14: tuần bắt đầu Thứ Hai 00:00 VN và dài đúng 7 ngày", () => {
    const bounds = weekBounds(NOW, 0);

    expect(bounds.start.toISOString()).toBe("2026-12-20T17:00:00.000Z");
    expect(bounds.end.toISOString()).toBe("2026-12-27T17:00:00.000Z");
  });

  it("AC-14: nhãn tuần cùng tháng và qua năm", () => {
    const thisWeek = weekSchedule({ events: [], now: NOW, weekOffset: 0, channels: CHANNELS });
    const nextWeek = weekSchedule({ events: [], now: NOW, weekOffset: 1, channels: CHANNELS });

    expect(weekRangeLabel(thisWeek)).toBe("Tuần 21 – 27/12/2026");
    expect(weekRangeLabel(nextWeek)).toBe("Tuần 28/12 – 03/01/2027");
  });

  it("AC-14: đã có mã YouTube và đã qua giờ → Published; có mã YouTube còn hẹn → Scheduled; chưa lên YouTube → Pending", () => {
    const past = new Date(NOW.getTime() - 1000);
    const future = new Date(NOW.getTime() + 1000);

    expect(eventStatusOf({ isOnYoutube: true, at: past }, NOW)).toBe(EventStatus.Published);
    expect(eventStatusOf({ isOnYoutube: true, at: future }, NOW)).toBe(EventStatus.Scheduled);
    expect(eventStatusOf({ isOnYoutube: false, at: future }, NOW)).toBe(EventStatus.Pending);
  });
});
