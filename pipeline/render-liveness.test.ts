import { describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { runEndCountsAsDead, stillDeadAtWrite } from "./render-liveness";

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

describe("stillDeadAtWrite — nhánh run đã kết thúc kiểm lại lúc ghi (review vòng 2, minor a)", () => {
  const scannedAt = new Date("2026-12-07T12:00:00Z");
  const now = new Date("2026-12-07T13:00:00Z");

  it("so updated_at ở độ chính xác mili giây — cột có micro giây (now() của SQL) vẫn khớp mốc lúc quét đọc về qua JS Date", () => {
    const candidate = { id: 7, history: false, runUrl: "https://github.com/example/studio/actions/runs/1", runTerminated: true, updatedAt: scannedAt };
    const query = new PgDialect().sqlToQuery(stillDeadAtWrite(candidate, now)!);
    expect(query.sql).not.toMatch(/"videos"\."updated_at" <= /);
  });

  it("điều kiện ghi có cả run_url lẫn updated_at không mới hơn mốc lúc quét — video vừa được claim lại không bị requeue", () => {
    const candidate = { id: 7, history: true, runUrl: "https://github.com/example/studio/actions/runs/1", runTerminated: true, updatedAt: scannedAt };
    const query = new PgDialect().sqlToQuery(stillDeadAtWrite(candidate, now)!);
    expect(query.sql).toMatch(/"run_url" = /);
    expect(query.sql).toContain(`date_trunc('milliseconds', "videos"."updated_at") <= `);
    expect(query.params).toContain(candidate.runUrl);
    expect(query.params).toContain(scannedAt.toISOString());
  });
});
