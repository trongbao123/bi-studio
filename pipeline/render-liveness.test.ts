import { describe, expect, it } from "vitest";
import { runEndCountsAsDead } from "./render-liveness";

describe("runEndCountsAsDead — video vừa được nhận chưa kịp ghi run_url mới (VIEW-ENGINE review round 1, minor g)", () => {
  const now = new Date("2026-12-07T13:00:00Z");

  it("run cũ đã kết thúc nhưng nhịp tim mới 1 phút trước (video lịch sử vừa claim, run_url còn cũ) → CHƯA coi là chết", () => {
    expect(runEndCountsAsDead({ runTerminated: true, updatedAt: new Date("2026-12-07T12:59:00Z"), now })).toBe(false);
  });

  it("run đã kết thúc và im lặng quá thời gian ân hạn → chết", () => {
    expect(runEndCountsAsDead({ runTerminated: true, updatedAt: new Date("2026-12-07T12:50:00Z"), now })).toBe(true);
  });

  it("run chưa kết thúc thì không bao giờ tính là chết bằng đường này", () => {
    expect(runEndCountsAsDead({ runTerminated: false, updatedAt: new Date("2026-12-07T10:00:00Z"), now })).toBe(false);
  });
});
