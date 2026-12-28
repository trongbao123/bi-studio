import { beforeEach, describe, expect, it, vi } from "vitest";

const DAY = 86_400_000;

const m = vi.hoisted(() => ({ reconnect: new Set<string>(), rows: [] as unknown[], settings: {} as Record<string, unknown>, saved: {} as Record<string, unknown>, views: vi.fn(), failDb: false }));

vi.mock("./youtube-analytics", () => ({ videoViewsBetween: (...a: unknown[]) => m.views(...a), retentionCurve: vi.fn(), videoStats: vi.fn() }));

vi.mock("./youtube", () => ({ needsReconnect: async (channel: string) => m.reconnect.has(channel) }));

vi.mock("@/db", () => ({
  db: () => ({
    select: (projection: Record<string, unknown>) => {
      if (m.failDb) throw new Error("db down");
      const isSetting = "value" in projection;
      const self = { from: () => self, innerJoin: () => self, where: () => self, orderBy: () => self, limit: () => self, then: (resolve: (r: unknown[]) => void) => resolve(isSetting ? [{ value: m.settings[String(Object.keys(m.settings).at(-1))] }] : m.rows) };
      return self;
    },
    insert: () => ({ values: (v: { key: string; value: unknown }) => ({ onConflictDoUpdate: async () => { m.saved[v.key] = v.value; } }) }),
  }),
}));

const { syncEarlyViews, syncHealthHistory } = await import("./video-insights-snapshot");

/** Video đã đăng `daysAgo` ngày trước. */
const video = (id: string, daysAgo: number) => ({ id, channel: "lich-su", publishAt: new Date(Date.now() - daysAgo * DAY) });

beforeEach(() => {
  m.rows = [];
  m.settings = {};
  m.saved = {};
  m.failDb = false;
  m.reconnect.clear();
  m.views.mockReset();
});

describe("syncEarlyViews", () => {
  it("AC-22: đọc tối đa 6 video mỗi lượt dù có nhiều video đủ hạn", async () => {
    m.rows = Array.from({ length: 10 }, (_, i) => video(`v${i}`, 10));
    m.views.mockResolvedValue(100);

    await syncEarlyViews(Date.now() + 60_000);

    expect(m.views).toHaveBeenCalledTimes(6);
  });

  it("AC-22: video chưa đủ 3 ngày thì chưa đọc", async () => {
    m.rows = [video("moi", 1)];

    await syncEarlyViews(Date.now() + 60_000);

    expect(m.views).not.toHaveBeenCalled();
  });

  it("AC-22: Analytics chưa có số (null) thì không lưu 0 mà đếm một lần hụt, lượt sau đọc lại", async () => {
    m.rows = [video("a", 10)];
    m.views.mockResolvedValue(null);

    await syncEarlyViews(Date.now() + 60_000);

    expect((m.saved.yt_views_first2d as Record<string, { views: number | null; misses: number }>).a).toMatchObject({ views: null, misses: 1 });
  });

  it("AC-22: hụt liên tiếp 3 đêm thì bỏ qua video đó, không gọi Analytics nữa", async () => {
    m.settings = { yt_views_first2d: { a: { channel: "lich-su", publishedAt: 1, views: null, misses: 3, at: 2 } } };
    m.rows = [video("a", 10)];

    await syncEarlyViews(Date.now() + 60_000);

    expect(m.views).not.toHaveBeenCalled();
  });

  it("AC-22: mới hụt 2 đêm thì vẫn thử lại", async () => {
    m.settings = { yt_views_first2d: { a: { channel: "lich-su", publishedAt: 1, views: null, misses: 2, at: 2 } } };
    m.rows = [video("a", 10)];
    m.views.mockResolvedValue(70);

    await syncEarlyViews(Date.now() + 60_000);

    expect((m.saved.yt_views_first2d as Record<string, { views: number }>).a.views).toBe(70);
  });

  it("AC-22: quá hạn chót thì dừng ngay, không gọi Analytics", async () => {
    m.rows = [video("a", 10), video("b", 10)];

    const log = await syncEarlyViews(Date.now() - 1);

    expect(m.views).not.toHaveBeenCalled();
    expect(log).toContain("0/");
  });

  it("AC-22: lỗi DB không ném, trả dòng log lỗi", async () => {
    m.failDb = true;

    await expect(syncEarlyViews(Date.now() + 60_000)).resolves.toContain("lỗi");
  });

  it("AC-22: video đã có số được giữ nguyên, không đọc lại", async () => {
    m.settings = { yt_views_first2d: { a: { channel: "lich-su", publishedAt: 1, views: 55, at: 2 } } };
    m.rows = [video("a", 10)];

    await syncEarlyViews(Date.now() + 60_000);

    expect(m.views).not.toHaveBeenCalled();
    expect((m.saved.yt_views_first2d as Record<string, { views: number }>).a.views).toBe(55);
  });
});

describe("syncHealthHistory", () => {
  it("AC-22: lỗi DB không ném", async () => {
    m.failDb = true;

    await expect(syncHealthHistory(new Date())).resolves.toContain("lỗi");
  });

  it("AC-22: ghi lịch sử cho nhóm gộp và từng kênh chủ lực", async () => {
    await syncHealthHistory(new Date());

    expect(Object.keys(m.saved.yt_channel_health_history as object).sort()).toEqual(["all", "bong-da", "chuyen-doi", "lich-su", "trinh-tham"]);
  });
});

describe("syncEarlyViews khi Analytics lỗi", () => {
  it("AC-22: gọi Analytics ném lỗi (mạng, token) không tính là hụt và không lưu mục nào", async () => {
    m.rows = [video("a", 10)];
    m.views.mockRejectedValue(new Error("boom"));

    await syncEarlyViews(Date.now() + 60_000);

    expect(Object.keys((m.saved.yt_views_first2d as object) ?? {})).toEqual([]);
  });
});

describe("syncEarlyViews — kênh cần kết nối lại và chạy thử", () => {
  it("AC-22: kênh đang cần kết nối lại thì bỏ qua, không gọi Analytics và không tính hụt", async () => {
    m.reconnect.add("lich-su");
    m.rows = [video("a", 10)];

    await syncEarlyViews(Date.now() + 60_000);

    expect(m.views).not.toHaveBeenCalled();
    expect(Object.keys((m.saved.yt_views_first2d as object) ?? {})).toEqual([]);
  });

  it("AC-22: chạy thử (dryRun) chỉ liệt kê, không gọi Analytics và không ghi gì", async () => {
    m.rows = [video("a", 10), video("b", 10)];

    const log = await syncEarlyViews(Date.now() + 60_000, { dryRun: true });

    expect(m.views).not.toHaveBeenCalled();
    expect(m.saved.yt_views_first2d).toBeUndefined();
    expect(log).toContain("chạy thử");
    expect(log).toContain("2");
  });
});
