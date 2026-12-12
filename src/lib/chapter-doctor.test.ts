import { describe, expect, it } from "vitest";
import { doctorVerdict, shortAxisLabel } from "./chapter-doctor";

describe("doctorVerdict", () => {
  it("từ ngưỡng đạt trở lên → Đạt", () => expect(doctorVerdict(95)).toEqual({ tone: "ok", label: "Đạt" }));
  it("giữa ngưỡng chặn và ngưỡng đạt → Cần xem", () => expect(doctorVerdict(75)).toEqual({ tone: "warn", label: "Cần xem" }));
  it("dưới ngưỡng chặn → Chưa đạt", () => expect(doctorVerdict(69)).toEqual({ tone: "bad", label: "Chưa đạt" }));
});

describe("shortAxisLabel", () => {
  it("rút gọn tên trục dài để vừa ô hẹp trên điện thoại", () => {
    expect(shortAxisLabel("Xung đột và leo thang")).toBe("Leo thang");
    expect(shortAxisLabel("Tính chủ động của nhân vật")).toBe("Chủ động");
  });
  it("tên đã ngắn hoặc chưa biết thì giữ nguyên", () => {
    expect(shortAxisLabel("Cốt truyện")).toBe("Cốt truyện");
    expect(shortAxisLabel("Trục lạ")).toBe("Trục lạ");
  });
});
