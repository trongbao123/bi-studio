import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const CURVE = [
  { ratio: 0.1, watch: 0.9, relative: 0.5 },
  { ratio: 0.2, watch: 0.7, relative: 0.5 },
  { ratio: 0.5, watch: 0.4, relative: 0.5 },
];

const { retentionCurve, videoStats, insertValues, savedSnapshots, recentRows, stored } = vi.hoisted(() => ({
  stored: { rows: [] as unknown[] },
  retentionCurve: vi.fn(),
  videoStats: vi.fn(),
  insertValues: vi.fn(),
  savedSnapshots: [] as unknown[],
  recentRows: [
    { id: "v-ok", channel: "lich-su", durationSec: 100 },
    { id: "v-throws", channel: "lich-su", durationSec: 100 },
    { id: "v-ok-2", channel: "chuyen-doi", durationSec: 200 },
  ],
}));

vi.mock("./youtube-analytics", () => ({
  retentionCurve: (...args: unknown[]) => retentionCurve(...args),
  videoStats: (...args: unknown[]) => videoStats(...args),
}));

/** Chuỗi gọi kiểu drizzle (.from().innerJoin().where().orderBy().limit()) — mọi bước trả về chính nó, `then` trả `rows`. */
function chain(rows: unknown[]) {
  const self = {
    from: () => self, innerJoin: () => self, where: () => self, orderBy: () => self, limit: () => self,
    then: (resolve: (rows: unknown[]) => void) => resolve(rows),
  };
  return self;
}

vi.mock("@/db", () => ({
  db: () => ({
    select: (projection: Record<string, unknown>) => ("value" in projection ? chain(stored.rows) : chain(recentRows)),
    insert: () => ({
      values: (value: { value: unknown }) => {
        insertValues(value);
        savedSnapshots.push(value.value);
        return { onConflictDoUpdate: async () => {} };
      },
    }),
  }),
}));

describe("readVideoInsightsSnapshot", () => {
  afterEach(() => {
    stored.rows = [];
  });

  it("AC-5/G3: snapshot cũ chỉ có sec30/sec60 đọc ra min2/min5/views/impressions/channel là null", async () => {
    stored.rows = [{ value: { old: { sec30: 70, sec60: 50, ctr: 3, avgViewPct: 40, at: 5 } } }];
    const { readVideoInsightsSnapshot } = await import("./video-insights-snapshot");
    const snapshot = await readVideoInsightsSnapshot();

    expect(snapshot.old).toEqual({ channel: null, views: null, impressions: null, ctr: 3, avgViewPct: 40, min2: null, min5: null, at: 5 });
  });

  it("G3: field sai kiểu (chuỗi, NaN) đọc mềm thành null, entry hỏng bị bỏ", async () => {
    stored.rows = [{ value: { bad: { channel: 7, views: "9", impressions: Number.NaN, ctr: null, min2: "x", at: 1 }, broken: "x" } }];
    const { readVideoInsightsSnapshot } = await import("./video-insights-snapshot");
    const snapshot = await readVideoInsightsSnapshot();

    expect(snapshot.bad).toMatchObject({ channel: null, views: null, impressions: null, min2: null, at: 1 });
    expect(snapshot.broken).toBeUndefined();
  });
});

describe("syncVideoInsightsSnapshot", () => {
  beforeEach(() => {
    retentionCurve.mockReset();
    videoStats.mockReset();
    insertValues.mockReset();
    savedSnapshots.length = 0;
  });

  it("lỗi 1 video (retentionCurve ném lỗi) không chặn các video còn lại, và lưu DẦN sau mỗi video chứ không chỉ cuối lô", async () => {
    retentionCurve
      .mockResolvedValueOnce(CURVE)
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce(CURVE);
    videoStats
      .mockResolvedValueOnce({ views: 10, avgViewPercentage: 40, avgViewDuration: 50, impressions: 100, impressionsCtr: 4.2 })
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce({ views: 10, avgViewPercentage: 40, avgViewDuration: 50, impressions: 100, impressionsCtr: 4.2 });
    const { syncVideoInsightsSnapshot } = await import("./video-insights-snapshot");
    const result = await syncVideoInsightsSnapshot();
    expect(result).toContain("2/3");
    // Lưu dần: 2 video đọc thành công → snapshot lưu 2 lần (không phải 1 lần duy nhất ở cuối).
    // Không đếm các lần ghi đường cong `yt_retention:*` (VIEW-ENGINE AC-7) — đó là khoá riêng, không phải snapshot.
    const snapshotWrites = insertValues.mock.calls.filter(([row]) => !String((row as { key: unknown }).key).startsWith("yt_retention:"));
    expect(snapshotWrites).toHaveLength(2);
    const last = savedSnapshots.at(-1) as Record<string, unknown>;
    expect(Object.keys(last)).toEqual(["v-ok", "v-ok-2"]);
  });

  it("AC-5/AC-3: entry ghi channel, views, impressions, min2 nội suy (video 200s, mốc 120s → 34), min5 null khi video ngắn hơn mốc", async () => {
    const longCurve = [{ ratio: 0.1, watch: 0.9, relative: 0.5 }, { ratio: 0.5, watch: 0.4, relative: 0.5 }, { ratio: 1, watch: 0.1, relative: 0.5 }];
    retentionCurve.mockResolvedValue(longCurve);
    videoStats.mockResolvedValue({ views: 77, avgViewPercentage: 40, avgViewDuration: 50, impressions: 900, impressionsCtr: 4.2 });
    const { syncVideoInsightsSnapshot } = await import("./video-insights-snapshot");
    await syncVideoInsightsSnapshot();
    const last = savedSnapshots.at(-1) as Record<string, Record<string, unknown>>;

    expect(last["v-ok-2"]).toMatchObject({ channel: "chuyen-doi", views: 77, impressions: 900, ctr: 4.2, avgViewPct: 40, min2: 34, min5: null });
    expect(last["v-ok-2"]).not.toHaveProperty("sec30");
  });

  it("chỉ gọi videoStats (CTR/%xem) cho 2 kênh đang chạy, không gọi cho kênh khác", async () => {
    retentionCurve.mockResolvedValue(CURVE);
    videoStats.mockResolvedValue({ views: 1, avgViewPercentage: 1, avgViewDuration: 1, impressions: 1, impressionsCtr: 1 });
    const { syncVideoInsightsSnapshot } = await import("./video-insights-snapshot");
    await syncVideoInsightsSnapshot();
    expect(videoStats).toHaveBeenCalledTimes(3); // cả 3 dòng fixture đều thuộc lich-su/chuyen-doi
    for (const call of videoStats.mock.calls) expect(["lich-su", "chuyen-doi"]).toContain(call[0]);
  });

  it("hết hạn chót TRƯỚC khi bắt đầu thì dừng ngay, không gọi Analytics video nào, log rõ số còn lại", async () => {
    retentionCurve.mockResolvedValue(CURVE);
    videoStats.mockResolvedValue({ views: 1, avgViewPercentage: 1, avgViewDuration: 1, impressions: 1, impressionsCtr: 1 });
    const { syncVideoInsightsSnapshot } = await import("./video-insights-snapshot");
    const result = await syncVideoInsightsSnapshot(Date.now() - 1);
    expect(result).toContain("0/3");
    expect(result).toContain("còn 3 video chưa làm");
    expect(retentionCurve).not.toHaveBeenCalled();
    expect(videoStats).not.toHaveBeenCalled();
  });

  it("hết hạn chót GIỮA CHỪNG thì dừng êm, giữ lại phần đã đọc (không mất video đã lưu)", async () => {
    const deadlineAt = Date.now() + 20;
    retentionCurve.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30)); // video đầu tiên "chậm" đủ để vượt hạn chót trước video kế tiếp.
      return CURVE;
    });
    videoStats.mockResolvedValue({ views: 1, avgViewPercentage: 1, avgViewDuration: 1, impressions: 1, impressionsCtr: 1 });
    const { syncVideoInsightsSnapshot } = await import("./video-insights-snapshot");
    const result = await syncVideoInsightsSnapshot(deadlineAt);
    expect(result).toContain("1/3");
    expect(result).toContain("còn 2 video chưa làm");
  });
});

describe("syncVideoInsightsSnapshot với đường cong giữ chân (VIEW-ENGINE AC-7, case 16/17)", () => {
  const STATS = { views: 10, avgViewPercentage: 40, avgViewDuration: 50, impressions: 100, impressionsCtr: 4.2 };
  const originalRows = [...recentRows];

  type SavedRow = { key?: string; value?: { curve?: unknown[]; durationSec?: number } };
  const retentionWrites = () => (insertValues.mock.calls as [SavedRow][]).map(([row]) => row).filter((row) => row.key?.startsWith("yt_retention:"));

  beforeEach(() => {
    retentionCurve.mockReset();
    videoStats.mockReset();
    insertValues.mockReset();
    savedSnapshots.length = 0;
  });

  afterEach(() => {
    recentRows.splice(0, recentRows.length, ...originalRows);
  });

  it("case 16: video có bản ghi duration_sec null + bản ghi 4654 → vẫn gọi retentionCurve và min2 có số", async () => {
    recentRows.splice(0, recentRows.length,
      { id: "dup", channel: "lich-su", durationSec: null as unknown as number },
      { id: "dup", channel: "lich-su", durationSec: 4654 },
    );
    retentionCurve.mockResolvedValue([{ ratio: 0.02, watch: 0.8, relative: 0.5 }, { ratio: 0.03, watch: 0.6, relative: 0.5 }]);
    videoStats.mockResolvedValue(STATS);
    const { syncVideoInsightsSnapshot } = await import("./video-insights-snapshot");
    await syncVideoInsightsSnapshot();
    expect(retentionCurve).toHaveBeenCalledWith("lich-su", "dup");
    const last = savedSnapshots.at(-1) as Record<string, { min2: number | null }>;
    expect(last.dup.min2).not.toBeNull();
  });

  it("case 16: đường cong được lưu theo khoá yt_retention:<kênh>:<id> kèm thời lượng 4654", async () => {
    recentRows.splice(0, recentRows.length,
      { id: "dup", channel: "lich-su", durationSec: null as unknown as number },
      { id: "dup", channel: "lich-su", durationSec: 4654 },
    );
    retentionCurve.mockResolvedValue(CURVE);
    videoStats.mockResolvedValue(STATS);
    const { syncVideoInsightsSnapshot } = await import("./video-insights-snapshot");
    await syncVideoInsightsSnapshot();
    const writes = retentionWrites();
    expect(writes.length).toBeGreaterThan(0);
    expect(writes[0].key).toBe("yt_retention:lich-su:dup");
    expect(writes[0].value?.durationSec).toBe(4654);
    expect(writes[0].value?.curve).toEqual(CURVE);
  });

  it("case 17: retentionCurve trả mảng rỗng thì KHÔNG ghi đè khoá yt_retention bằng rỗng", async () => {
    retentionCurve.mockResolvedValue([]);
    videoStats.mockResolvedValue(STATS);
    const { syncVideoInsightsSnapshot } = await import("./video-insights-snapshot");
    await syncVideoInsightsSnapshot();
    expect(retentionCurve).toHaveBeenCalled();
    expect(retentionWrites()).toHaveLength(0);
  });

  it("case 17: retentionCurve trả null (thiếu quyền) cũng không ghi khoá yt_retention", async () => {
    retentionCurve.mockResolvedValue(null);
    videoStats.mockResolvedValue(STATS);
    const { syncVideoInsightsSnapshot } = await import("./video-insights-snapshot");
    await syncVideoInsightsSnapshot();
    expect(retentionWrites()).toHaveLength(0);
  });

  it("saveRetentionCurve ném lỗi ở một video thì vẫn lưu snapshot video đó và đi tiếp các video còn lại", async () => {
    retentionCurve.mockResolvedValue(CURVE);
    videoStats.mockResolvedValue(STATS);
    insertValues.mockImplementation((row: SavedRow) => {
      if (row.key?.startsWith("yt_retention:")) throw new Error("db đứt");
    });
    const { syncVideoInsightsSnapshot } = await import("./video-insights-snapshot");
    const result = await syncVideoInsightsSnapshot();
    insertValues.mockReset();
    expect(result).toContain("3/3");
    const last = savedSnapshots.at(-1) as Record<string, unknown>;
    expect(Object.keys(last)).toEqual(["v-ok", "v-throws", "v-ok-2"]);
  });
});
