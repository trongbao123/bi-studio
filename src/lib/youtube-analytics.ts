import { channelToken, clearNeedsReconnect, isInsufficientScopeError, markNeedsReconnect } from "./youtube";

const REPORTS_API = "https://youtubeanalytics.googleapis.com/v2/reports";
/** Report retention cần khoảng ngày rộng để lấy cả video cũ — YouTube Analytics không có API "từ lúc đăng". */
const RETENTION_START_DATE = "2015-01-01";
const MS_PER_DAY = 86_400_000;

/** Một điểm trên đường cong giữ chân: tỉ lệ thời gian video đã trôi qua và tỉ lệ người xem còn ở lại. */
export type RetentionPoint = { ratio: number; watch: number; relative: number };
export type VideoStats = { views: number; avgViewPercentage: number; avgViewDuration: number; impressionsCtr: number | null };

type AnalyticsReport = { columnHeaders?: { name: string }[]; rows?: (string | number)[][] };

const isoDate = (d: Date) => d.toISOString().slice(0, 10);
/** Google trả 403 khi token thiếu scope (vd chưa có yt-analytics.readonly). */
const HTTP_FORBIDDEN = 403;

/** Giá trị một cột theo TÊN cột (vị trí cột có thể đổi giữa các lượt gọi), không theo vị trí. */
function columnValue(report: AnalyticsReport, row: (string | number)[], name: string): number {
  const index = (report.columnHeaders ?? []).findIndex((c) => c.name === name);
  if (index === -1) return 0;
  const n = Number(row[index]);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Gọi `reports` của YouTube Analytics cho 1 kênh. Token thiếu scope `yt-analytics.readonly` (403 insufficientPermissions)
 * → đánh dấu kênh cần kết nối lại và trả `null` thay vì ném, để không làm hỏng các việc khác đang chạy cho kênh đó.
 */
async function fetchReport(channel: string, params: Record<string, string>): Promise<AnalyticsReport | null> {
  const token = await channelToken(channel);
  const url = `${REPORTS_API}?${new URLSearchParams({ ids: "channel==MINE", ...params })}`;
  const reportResponse = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const body = (await reportResponse.json().catch(() => ({}))) as AnalyticsReport & { error?: unknown };
  if (!reportResponse.ok) {
    if (reportResponse.status === HTTP_FORBIDDEN && isInsufficientScopeError(body)) {
      await markNeedsReconnect(channel);
      return null;
    }
    throw new Error(`YouTube Analytics lỗi: ${reportResponse.status} ${JSON.stringify(body).slice(0, 200)}`);
  }
  await clearNeedsReconnect(channel);
  return body;
}

/**
 * Đường cong giữ chân của 1 video: % thời gian đã trôi qua (0–1, ~100 điểm) so với tỉ lệ người xem còn lại
 * và so với trung bình các video cùng độ dài trên YouTube. Token thiếu quyền Analytics → `null`
 * (kiểm `needsReconnect(channel)` để hiện nút "Kết nối lại YouTube").
 */
export async function retentionCurve(channel: string, videoId: string): Promise<RetentionPoint[] | null> {
  const report = await fetchReport(channel, {
    startDate: RETENTION_START_DATE,
    endDate: isoDate(new Date()),
    dimensions: "elapsedVideoTimeRatio",
    metrics: "audienceWatchRatio,relativeRetentionPerformance",
    filters: `video==${videoId}`,
  });
  if (!report) return null;
  return (report.rows ?? []).map((row) => ({
    ratio: columnValue(report, row, "elapsedVideoTimeRatio"),
    watch: columnValue(report, row, "audienceWatchRatio"),
    relative: columnValue(report, row, "relativeRetentionPerformance"),
  }));
}

/** CTR hiển thị (impressions → click): một số kênh/video không có đủ số liệu để YouTube trả cột này → `null`. */
async function impressionsCtr(channel: string, videoId: string, startDate: string, endDate: string): Promise<number | null> {
  try {
    const report = await fetchReport(channel, { startDate, endDate, metrics: "impressions,impressionsClickThroughRate", filters: `video==${videoId}` });
    const row = report?.rows?.[0];
    return row ? columnValue(report, row, "impressionsClickThroughRate") : null;
  } catch {
    return null;
  }
}

/**
 * Số liệu tổng quan của 1 video trong `days` ngày gần nhất: lượt xem, % xem trung bình, thời gian xem trung bình, CTR.
 * Token thiếu quyền Analytics → `null` (kiểm `needsReconnect(channel)`).
 */
export async function videoStats(channel: string, videoId: string, days: number): Promise<VideoStats | null> {
  const endDate = new Date();
  const startDate = new Date(endDate.getTime() - days * MS_PER_DAY);
  const report = await fetchReport(channel, {
    startDate: isoDate(startDate),
    endDate: isoDate(endDate),
    metrics: "views,averageViewPercentage,averageViewDuration",
    filters: `video==${videoId}`,
  });
  if (!report) return null;
  const row = report.rows?.[0] ?? [];
  return {
    views: columnValue(report, row, "views"),
    avgViewPercentage: columnValue(report, row, "averageViewPercentage"),
    avgViewDuration: columnValue(report, row, "averageViewDuration"),
    impressionsCtr: await impressionsCtr(channel, videoId, isoDate(startDate), isoDate(endDate)),
  };
}
