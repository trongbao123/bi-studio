import { expect, it } from "vitest";
import { comparisonRivals } from "../scripts/life-meta-preview-rivals";

it("chọn đối thủ chụp cùng lượt, bỏ kênh mình và kênh ẩn sub", () => {
  const sample = { channel_id: "rival", upload_date: "20261214", view_count: 9800, channel_follower_count: 210 };
  const observations = [
    { ...sample, id: "hidden00001", channel_follower_count: null },
    { ...sample, id: "self0000001", channel_id: "mine", view_count: 1000000 },
    { ...sample, id: "rival000001" },
    { ...sample, id: "rival000002", view_count: 40000, channel_follower_count: 12000 },
  ];
  expect(comparisonRivals({ observations, ownChannelId: "mine", observedAt: "2026-12-15T00:00:00Z" })).toEqual(["rival000001", "rival000002"]);
});

it("cho phép SELECT trong transaction READ ONLY, chặn UPDATE trước khi gửi vào driver", async () => {
  const { vi } = await import("vitest");
  const { sql } = await import("drizzle-orm");
  const begin = vi.fn(async (_mode, work) => work({ unsafe: () => ({ values: () => Promise.resolve([[1]]) }) }));
  vi.doMock("postgres", () => ({ default: () => ({ begin, end: vi.fn() }) }));
  vi.stubEnv("DB_URL", "");
  vi.stubEnv("DATABASE_URL", "postgres://preview.invalid/test");
  try {
    const { db } = await import("../scripts/life-meta-preview-db");
    const rows = await db().select({ ok: sql<number>`1` }).from(sql`(select 1) as probe`);
    expect(rows).toEqual([{ ok: 1 }]);
    await expect(db().execute(sql`update videos set title = title`)).rejects.toThrow();
    expect(begin).toHaveBeenCalledOnce();
    expect(begin.mock.calls[0][0]).toBe("read only");
  } finally {
    vi.doUnmock("postgres");
    vi.unstubAllEnvs();
  }
});

it("giữ cùng hai ảnh đối thủ khi dựng lại từ snapshot vòng 1", async () => {
  const { readPreviewRivals } = await import("../scripts/life-meta-preview-rivals");
  const sample = { channel_id: "rival", upload_date: "20261214", view_count: 9800, channel_follower_count: 210, title: "Truyện đời", description: "Lời mở" };
  const snapshot = { observedAt: "2026-12-15T00:00:00Z", observations: [
    { ...sample, id: "rival000001" }, { ...sample, id: "rival000002", view_count: 5000 },
  ] };
  const rivals = readPreviewRivals({ snapshot, ownChannelId: "mine" });
  expect(rivals.best).toEqual(["rival000001", "rival000002"]);
  expect(rivals.observations).toEqual(snapshot.observations);
});
