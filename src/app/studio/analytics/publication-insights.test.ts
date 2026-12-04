import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { PublicationInsights } from "./publication-insights";

const reports = vi.hoisted(() => ({ historical: vi.fn(), reach: vi.fn(), demographics: vi.fn(), retention: vi.fn() }));
const daily = vi.hoisted(() => vi.fn());
vi.mock("./analyst-report", () => ({ readPublicationDiagnosis: async () => null }));
vi.mock("@/lib/reach-history", () => ({ readHistoricalReach: reports.historical }));
vi.mock("@/lib/youtube-analytics", () => ({
  publicationTraffic: async () => [], publicationDailyMetrics: daily, publishedThumbnailReach: reports.reach, viewerDemographics: reports.demographics, retentionCurve: reports.retention,
}));

const publication = { channel: "chuyen-doi", id: "yt-test", title: "Phim", format: "Video dài", duration: 100 };

beforeEach(() => {
  vi.resetAllMocks();
  reports.reach.mockResolvedValue({ impressions: 1000, ctrFraction: 0.03 });
  reports.demographics.mockResolvedValue([{ age: "age25-34", gender: "female", percent: 45 }]);
  reports.retention.mockResolvedValue([{ ratio: 0.1, watch: 0.9, relative: 0.5 }, { ratio: 0.15, watch: 0.5, relative: 0.2 }]);
});

it("displays source-backed cohorts, title review link and the same retention drop as Analyst", async () => {
  const html = renderToStaticMarkup(await PublicationInsights({ publication }));
  expect(html).toContain("25-34");
  expect(html).toContain("45%");
  expect(html).toContain("3%");
  expect(html).toContain("giây 10");
  expect(html).toContain("40 điểm %");
  expect(html).toContain("studio.youtube.com/video/yt-test/edit");
  for (const report of Object.values(reports)) expect(report).toHaveBeenCalledWith("chuyen-doi", "yt-test");
});

it("renders independent unavailable and privacy states when reports are empty or disconnected", async () => {
  reports.reach.mockRejectedValue(new Error("upstream"));
  reports.retention.mockResolvedValue(null);
  reports.demographics.mockResolvedValue([]);
  const html = renderToStaticMarkup(await PublicationInsights({ publication }));
  expect(html).toContain("Cần quyền YouTube Analytics");
  expect(html).toContain("quyền riêng tư");
  expect(html).toContain("Chưa đọc được báo cáo");
  expect(html).toContain("/api/youtube/connect?channel=chuyen-doi");
  expect(html).not.toContain("giây 10");
  expect(html).not.toContain("0%");
});

it("offers reconnection after only Reporting access fails while keeping measured Analytics data", async () => {
  const { YoutubeAuthError } = await import("@/lib/youtube");
  reports.reach.mockRejectedValue(new YoutubeAuthError("missing Reporting scope"));
  const html = renderToStaticMarkup(await PublicationInsights({ publication }));
  expect(html).toContain("/api/youtube/connect?channel=chuyen-doi");
  expect(html).toContain("45%");
  expect(html).not.toContain("Kiểm tra / bật báo cáo ngày");
});

it("uses the selected report period and displays measured daily totals", async () => {
  daily.mockResolvedValue([{day: "2026-11-20", views: 17, minutes: 6, subscribers: 0}]);
  const html = renderToStaticMarkup(await PublicationInsights({publication, range: "7"}));
  expect(daily).toHaveBeenCalledWith(publication.channel, publication.id, 7);
  expect(html).toContain("0,1");
  expect(html).toContain("2026-11-20");
});
