import { describe, expect, it, vi } from "vitest";

const dbMock = vi.hoisted(() => ({ db: vi.fn() }));

vi.mock("@/db", () => ({ db: dbMock.db }));

import { diagnosisKey, groupPublicationDiagnoses, readPublicationDiagnoses, pickPublicationDiagnosis, type PublicationDiagnosis } from "./analyst-report";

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

describe("groupPublicationDiagnoses — gom nhận định theo bản đăng, 1 truy vấn thay cho từng dòng", () => {
  const row = (channel: string, youtubeId: string, overrides: Partial<PublicationDiagnosis>) => ({ channel, youtubeId, ...diagnosis(overrides) });

  it("nhiều lượt cùng video (mới nhất trước) → lấy lượt mới nhất CÓ insight", () => {
    const grouped = groupPublicationDiagnoses([
      row("lich-su", "v1", {}),
      row("lich-su", "v1", { insight: "nhận định cũ" }),
    ]);

    expect(grouped.get(diagnosisKey("lich-su", "v1"))?.insight).toBe("nhận định cũ");
  });

  it("cùng youtubeId ở hai kênh không lẫn nhau", () => {
    const grouped = groupPublicationDiagnoses([row("lich-su", "v1", { insight: "A" }), row("chuyen-doi", "v1", { insight: "B" })]);

    expect(grouped.get(diagnosisKey("lich-su", "v1"))?.insight).toBe("A");
    expect(grouped.get(diagnosisKey("chuyen-doi", "v1"))?.insight).toBe("B");
  });

  it("danh sách rỗng → Map rỗng", () => {
    expect(groupPublicationDiagnoses([]).size).toBe(0);
  });
});

describe("readPublicationDiagnoses — một truy vấn gộp", () => {
  /**
   * Dựng chuỗi truy vấn giả trả `rows` ở bước cuối và ghi lại cột được chọn.
   * @param rows - hàng trả về
   * @returns hàm select giả
   */
  function mockQuery(rows: unknown[]) {
    const orderBy = vi.fn().mockResolvedValue(rows);
    const where = vi.fn().mockReturnValue({ orderBy });
    const from = vi.fn().mockReturnValue({ where });
    const select = vi.fn().mockReturnValue({ from });
    dbMock.db.mockReturnValue({ select });

    return { select, where, orderBy };
  }

  it("danh sách rỗng → Map rỗng và không truy vấn", async () => {
    const query = mockQuery([]);

    const result = await readPublicationDiagnoses([]);

    expect(result.size).toBe(0);
    expect(query.select).not.toHaveBeenCalled();
  });

  it("chọn đủ cột kênh/id/ngưỡng/nhận định/đề xuất/ngày xong, đúng một lần select + where + orderBy", async () => {
    const query = mockQuery([]);

    await readPublicationDiagnoses([{ channel: "lich-su", youtubeId: "v1" }, { channel: "chuyen-doi", youtubeId: "v2" }]);

    expect(query.select).toHaveBeenCalledTimes(1);
    expect(Object.keys(query.select.mock.calls[0][0])).toEqual(["channel", "youtubeId", "belowThreshold", "insight", "recommendation", "finishedAt"]);
    expect(query.where).toHaveBeenCalledTimes(1);
    expect(query.orderBy).toHaveBeenCalledTimes(1);
  });

  it("hàng trả về được gom theo khoá kênh:id, lấy lượt mới nhất có nhận định", async () => {
    mockQuery([
      { channel: "lich-su", youtubeId: "v1", belowThreshold: false, insight: null, recommendation: null, finishedAt: null },
      { channel: "lich-su", youtubeId: "v1", belowThreshold: true, insight: "cũ", recommendation: "sửa", finishedAt: null },
      { channel: "chuyen-doi", youtubeId: "v1", belowThreshold: false, insight: "khác kênh", recommendation: null, finishedAt: null },
    ]);

    const result = await readPublicationDiagnoses([{ channel: "lich-su", youtubeId: "v1" }, { channel: "chuyen-doi", youtubeId: "v1" }]);

    expect(result.get(diagnosisKey("lich-su", "v1"))).toMatchObject({ insight: "cũ", belowThreshold: true });
    expect(result.get(diagnosisKey("chuyen-doi", "v1"))?.insight).toBe("khác kênh");
  });
});
