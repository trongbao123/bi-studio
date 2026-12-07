import { describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({ db: vi.fn() }));

import { pickPublicationDiagnosis, type PublicationDiagnosis } from "./analyst-report";

const diagnosis = (overrides: Partial<PublicationDiagnosis>): PublicationDiagnosis => ({
  belowThreshold: false,
  insight: null,
  recommendation: null,
  finishedAt: new Date("2026-12-08T00:00:00Z"),
  ...overrides,
});

describe("pickPublicationDiagnosis — chọn nhận định hiển thị trong Studio", () => {
  it("lượt done mới nhất không có insight (kết thúc vì thiếu nội dung gốc) → giữ nhận định AI của lượt cũ", () => {
    const newest = diagnosis({ finishedAt: new Date("2026-12-08T00:00:00Z") });
    const older = diagnosis({ insight: "khán giả rời ở cảnh mở đầu", recommendation: "rút ngắn mở đầu", finishedAt: new Date("2026-12-01T00:00:00Z") });
    expect(pickPublicationDiagnosis([newest, older])).toBe(older);
  });

  it("lượt mới nhất đã có insight → dùng lượt mới nhất", () => {
    const newest = diagnosis({ insight: "nhận định mới" });
    const older = diagnosis({ insight: "nhận định cũ" });
    expect(pickPublicationDiagnosis([newest, older])).toBe(newest);
  });

  it("không lượt nào có insight → trả lượt mới nhất như trước", () => {
    const newest = diagnosis({ belowThreshold: true });
    expect(pickPublicationDiagnosis([newest, diagnosis({})])).toBe(newest);
  });

  it("chưa có lượt done nào → null", () => {
    expect(pickPublicationDiagnosis([])).toBeNull();
  });
});
