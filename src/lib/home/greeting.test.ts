import { describe, expect, it } from "vitest";
import { greetingOf } from "./greeting";

/**
 * Thời điểm theo giờ Việt Nam.
 * @param hour - giờ 0–23 giờ Việt Nam
 * @param minute - phút
 * @returns thời điểm UTC tương ứng ngày 21/12/2026
 */
function vnTime(hour: number, minute: number): Date {
  const utcHour = hour - 7;

  return new Date(Date.UTC(2026, 11, 21, utcHour, minute));
}

describe("greetingOf", () => {
  it("AC-1: 05:00 chào buổi sáng, 04:59 vẫn là buổi tối", () => {
    expect(greetingOf(vnTime(5, 0))).toBe("Chào buổi sáng");
    expect(greetingOf(vnTime(4, 59))).toBe("Chào buổi tối");
  });

  it("AC-1: 11:00 chào buổi trưa, 10:59 buổi sáng", () => {
    expect(greetingOf(vnTime(11, 0))).toBe("Chào buổi trưa");
    expect(greetingOf(vnTime(10, 59))).toBe("Chào buổi sáng");
  });

  it("AC-1: 14:00 chào buổi chiều, 13:59 buổi trưa", () => {
    expect(greetingOf(vnTime(14, 0))).toBe("Chào buổi chiều");
    expect(greetingOf(vnTime(13, 59))).toBe("Chào buổi trưa");
  });

  it("AC-1: 18:00 chào buổi tối, 17:59 buổi chiều; lời chào không có tên riêng", () => {
    expect(greetingOf(vnTime(18, 0))).toBe("Chào buổi tối");
    expect(greetingOf(vnTime(17, 59))).toBe("Chào buổi chiều");
    expect(greetingOf(vnTime(20, 0))).not.toContain(",");
  });
});
