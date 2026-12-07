import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { curveMinutes } from "./retention-curve";
import { PublicationInsights } from "./publication-insights";

const retention = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/lib/retention-store", () => ({ readRetentionCurve: retention.read }));
vi.mock("./analyst-report", () => ({ readPublicationDiagnosis: async () => null }));
vi.mock("@/lib/reach-history", () => ({ readHistoricalReach: async () => null }));
vi.mock("@/lib/youtube-analytics", () => ({
  publicationTraffic: async () => [], publicationDailyMetrics: async () => [], publishedThumbnailReach: async () => null, viewerDemographics: async () => [], retentionCurve: async () => null,
}));

describe("curveMinutes (VIEW-ENGINE AC-8)", () => {
  it("đổi tỉ lệ thời lượng thành mốc phút để vẽ trục, làm tròn 1 chữ số thập phân", () => {
    expect(curveMinutes([{ ratio: 0, watch: 1, relative: 1 }, { ratio: 0.5, watch: 0.3, relative: 0.8 }], 4654)).toEqual([0, 38.8]);
  });

  it("đường cong rỗng thì không có mốc nào", () => {
    expect(curveMinutes([], 4654)).toEqual([]);
  });

  it("ratio 1 ứng đúng tổng số phút", () => {
    expect(curveMinutes([{ ratio: 1, watch: 0.1, relative: 0.5 }], 600)).toEqual([10]);
  });
});

describe("PublicationInsights với đường cong đã lưu (VIEW-ENGINE AC-8, case 18)", () => {
  const publication = { channel: "chuyen-doi", id: "yt-test", title: "Phim", format: "Video dài", duration: 4654 };
  const EMPTY_NOTE = "Chưa có số giữ chân cho bản đăng này.";

  beforeEach(() => {
    retention.read.mockReset();
  });

  it("case 18: bản đăng chưa có đường cong thì hiện đúng câu 'Chưa có số giữ chân cho bản đăng này.'", async () => {
    retention.read.mockResolvedValue(null);
    const html = renderToStaticMarkup(await PublicationInsights({ publication }));
    expect(retention.read).toHaveBeenCalledWith("chuyen-doi", "yt-test");
    expect(html).toContain(EMPTY_NOTE);
  });

  it("có đường cong đã lưu thì KHÔNG hiện câu báo trống", async () => {
    retention.read.mockResolvedValue({ curve: [{ ratio: 0, watch: 1, relative: 1 }, { ratio: 0.5, watch: 0.3, relative: 0.8 }], durationSec: 4654, at: 1 });
    const html = renderToStaticMarkup(await PublicationInsights({ publication }));
    expect(html).not.toContain(EMPTY_NOTE);
  });
});
