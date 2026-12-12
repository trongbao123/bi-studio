import { describe, expect, it } from "vitest";
import { describePublishAt, scheduleStrip } from "./home-schedule";

/** 12/12/2026 10:00 giờ Việt Nam (UTC+7) = 03:00Z. */
const NOW = new Date("2026-12-12T03:00:00Z");

describe("scheduleStrip", () => {
  it("trả đúng 7 ngày liên tiếp bắt đầu từ hôm nay (giờ Việt Nam), đánh dấu hôm nay", () => {
    const strip = scheduleStrip([], NOW);
    expect(strip).toHaveLength(7);
    expect(strip.map((d) => d.dayKey)).toEqual(["2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]);
    expect(strip[0]?.isToday).toBe(true);
    expect(strip[1]?.isToday).toBe(false);
  });

  it("không có video nào thì mọi ngày đều trống", () => {
    expect(scheduleStrip([], NOW).every((d) => d.empty && d.count === 0)).toBe(true);
  });

  it("xếp video vào ngày theo giờ Việt Nam, không theo UTC (20:00 VN = 13:00Z; 01:00 VN ngày sau = 18:00Z hôm trước)", () => {
    const strip = scheduleStrip([new Date("2026-12-13T13:00:00Z"), new Date("2026-12-13T18:00:00Z")], NOW);
    expect(strip.find((d) => d.dayKey === "2026-12-13")?.count).toBe(1);
    expect(strip.find((d) => d.dayKey === "2026-12-14")?.count).toBe(1);
    expect(strip.find((d) => d.dayKey === "2026-12-15")?.empty).toBe(true);
  });

  it("2 video cùng ngày đếm 2; ngoài khung 7 ngày hoặc đã qua thì bỏ qua", () => {
    const strip = scheduleStrip([new Date("2026-12-14T05:00:00Z"), new Date("2026-12-14T13:00:00Z"), new Date("2026-12-11T13:00:00Z"), new Date("2026-12-19T13:00:00Z")], NOW);
    expect(strip.find((d) => d.dayKey === "2026-12-14")?.count).toBe(2);
    expect(strip.reduce((sum, d) => sum + d.count, 0)).toBe(2);
  });

  it("nhãn thứ tiếng Việt và số ngày", () => {
    const first = scheduleStrip([], NOW)[0];
    expect(first?.weekday).toBe("T7");
    expect(first?.dayOfMonth).toBe(12);
    expect(scheduleStrip([], NOW)[1]?.weekday).toBe("CN");
  });
});

describe("describePublishAt", () => {
  it("chưa có giờ → 'Chưa hẹn giờ'", () => {
    expect(describePublishAt(null, NOW)).toBe("Chưa hẹn giờ");
  });

  it("hôm nay / ngày mai gọi bằng tên, kèm giờ Việt Nam", () => {
    expect(describePublishAt(new Date("2026-12-12T13:00:00Z"), NOW)).toBe("Hôm nay 20:00");
    expect(describePublishAt(new Date("2026-12-13T13:30:00Z"), NOW)).toBe("Ngày mai 20:30");
  });

  it("xa hơn thì ghi thứ + ngày/tháng", () => {
    expect(describePublishAt(new Date("2026-12-15T13:00:00Z"), NOW)).toBe("T3 15/12 20:00");
  });

  it("giờ đã qua thì nói rõ để chủ kênh biết phải hẹn lại", () => {
    expect(describePublishAt(new Date("2026-12-12T01:00:00Z"), NOW)).toBe("Đã quá giờ hẹn (08:00)");
  });
});
