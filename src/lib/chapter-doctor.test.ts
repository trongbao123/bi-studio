import { describe, expect, it } from "vitest";
import { doctorVerdict } from "./chapter-doctor";

describe("doctorVerdict", () => {
  it("từ ngưỡng đạt trở lên → Đạt", () => expect(doctorVerdict(80)).toEqual({ tone: "ok", label: "Đạt" }));
  it("giữa ngưỡng chặn và ngưỡng đạt → Cần xem", () => expect(doctorVerdict(75)).toEqual({ tone: "warn", label: "Cần xem" }));
  it("dưới ngưỡng chặn → Chưa đạt", () => expect(doctorVerdict(69)).toEqual({ tone: "bad", label: "Chưa đạt" }));
});
