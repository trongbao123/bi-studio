import { channelToken, clearNeedsReconnect, getReportingJobId, isInsufficientScopeError, markNeedsReconnect, saveReportingJobId } from "./youtube";

const REPORTS_API = "https://youtubeanalytics.googleapis.com/v2/reports";
/** Report retention cần khoảng ngày rộng để lấy cả video cũ — YouTube Analytics không có API "từ lúc đăng". */
const RETENTION_START_DATE = "2015-01-01";
const MS_PER_DAY = 86_400_000;
/** Google trả 403 khi token thiếu scope (vd chưa có yt-analytics.readonly). */
const HTTP_FORBIDDEN = 403;

/** Một điểm trên đường cong giữ chân: tỉ lệ thời gian video đã trôi qua và tỉ lệ người xem còn ở lại. */
export type RetentionPoint = { ratio: number; watch: number; relative: number };
export type VideoStats = { views: number; avgViewPercentage: number; avgViewDuration: number; impressionsCtr: number | null };

type AnalyticsReport = { columnHeaders?: { name: string }[]; rows?: (string | number)[][] };

const isoDate = (d: Date) => d.toISOString().slice(0, 10);

/** Giá trị một cột theo TÊN cột (vị trí cột có thể đổi giữa các lượt gọi), không theo vị trí. */
function columnValue(report: AnalyticsReport, row: (string | number)[], name: string): number {
  const index = (report.columnHeaders ?? []).findIndex((c) => c.name === name);
  if (index === -1) return 0;
  const n = Number(row[index]);
  return Number.isFinite(n) ? n : 0;
}

/** true nếu đọc được (tiếp tục đọc body); false nếu thiếu scope (đã đánh dấu needsReconnect, dừng ở đây); ném nếu lỗi khác. */
async function guardScopedResponse(channel: string, response: Response, body: { error?: unknown }): Promise<boolean> {
  if (response.ok) {
    await clearNeedsReconnect(channel);
    return true;
  }
  if (response.status === HTTP_FORBIDDEN && isInsufficientScopeError(body)) {
    await markNeedsReconnect(channel);
    return false;
  }
  throw new Error(`YouTube Analytics lỗi: ${response.status} ${JSON.stringify(body).slice(0, 200)}`);
}

/**
 * Gọi `reports` của YouTube Analytics API v2 cho 1 kênh (dùng cho retention + views/%/thời gian xem — KHÔNG hỗ trợ
 * `impressions`/`impressionsClickThroughRate`, 2 cột đó chỉ có ở YouTube Reporting API, xem `reachCtr`).
 * Token thiếu scope `yt-analytics.readonly` (403 insufficientPermissions) → đánh dấu kênh cần kết nối lại, trả `null`.
 */
async function fetchReport(channel: string, params: Record<string, string>): Promise<AnalyticsReport | null> {
  const token = await channelToken(channel);
  const url = `${REPORTS_API}?${new URLSearchParams({ ids: "channel==MINE", ...params })}`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const body = (await response.json().catch(() => ({}))) as AnalyticsReport & { error?: unknown };
  if (!(await guardScopedResponse(channel, response, body))) return null;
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

// --- CTR hiển thị (thumbnail impressions → click) qua YouTube Reporting API ---------------------------------------
// YouTube Analytics API v2 `reports` KHÔNG có `impressions`/`impressionsClickThroughRate` (đã kiểm docs
// developers.google.com/youtube/analytics/metrics — không có 2 cột này). CTR hiển thị chỉ có ở report
// `channel_reach_basic_a1` của YouTube Reporting API (cùng scope yt-analytics.readonly), tải theo job + CSV ngày.

const REPORTING_API = "https://youtubereporting.googleapis.com/v1";
/** Report "reach" theo video/ngày — cột `video_thumbnail_impressions(_ctr)` (developers.google.com/youtube/reporting/v1/reports/channel_reports). */
const REACH_REPORT_TYPE = "channel_reach_basic_a1";

type ReportingJob = { id: string; reportTypeId: string };
type ReportingReportFile = { startTime: string; downloadUrl: string };

/** GET tới Reporting API; cùng quy tắc 403 insufficientPermissions như `fetchReport`. */
async function reportingGet<T>(channel: string, token: string, path: string): Promise<T | null> {
  const response = await fetch(`${REPORTING_API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const body = (await response.json().catch(() => ({}))) as T & { error?: unknown };
  if (!(await guardScopedResponse(channel, response, body))) return null;
  return body;
}

async function createReportingJob(channel: string, token: string): Promise<string | null> {
  const jobResponse = await fetch(`${REPORTING_API}/jobs`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ reportTypeId: REACH_REPORT_TYPE, name: `reach-${channel}` }),
  });
  const body = (await jobResponse.json().catch(() => ({}))) as ReportingJob & { error?: unknown };
  if (!(await guardScopedResponse(channel, jobResponse, body))) return null;
  return body.id;
}

/** Job reach đã có cho kênh (DB → danh sách job thật → tạo mới); lưu lại để không tạo job lặp mỗi lần gọi. */
async function ensureReportingJob(channel: string, token: string): Promise<string | null> {
  const saved = await getReportingJobId(channel, REACH_REPORT_TYPE);
  if (saved) return saved;
  const existingJobs = await reportingGet<{ jobs?: ReportingJob[] }>(channel, token, "/jobs");
  if (existingJobs === null) return null;
  const jobId = existingJobs.jobs?.find((j) => j.reportTypeId === REACH_REPORT_TYPE)?.id ?? (await createReportingJob(channel, token));
  if (jobId) await saveReportingJobId(channel, REACH_REPORT_TYPE, jobId);
  return jobId;
}

/** Tải nội dung CSV của 1 report (lỗi/thiếu scope → `null`, không chặn các report khác). */
async function downloadReportCsv(channel: string, token: string, url: string): Promise<string | null> {
  const csvResponse = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (csvResponse.ok) {
    await clearNeedsReconnect(channel);
    return csvResponse.text();
  }
  const body = (await csvResponse.json().catch(() => ({}))) as { error?: unknown };
  if (csvResponse.status === HTTP_FORBIDDEN && isInsufficientScopeError(body)) {
    await markNeedsReconnect(channel);
    return null;
  }
  return null;
}

/** 1 dòng CSV reach report đã parse cho đúng video (cột khác bỏ qua). */
type ReachRow = { impressions: number; ctr: number };

/** Đọc CSV reach report theo TÊN cột ở dòng header (Reporting API không cam kết thứ tự cột), lọc theo videoId. */
function reachRowFor(csv: string, videoId: string): ReachRow | null {
  const [header, ...lines] = csv.trim().split("\n");
  if (!header) return null;
  const columns = header.split(",");
  const videoIdx = columns.indexOf("video_id");
  const impressionsIdx = columns.indexOf("video_thumbnail_impressions");
  const ctrIdx = columns.indexOf("video_thumbnail_impressions_ctr");
  if (videoIdx === -1 || impressionsIdx === -1 || ctrIdx === -1) return null;
  const line = lines.find((l) => l.split(",")[videoIdx] === videoId);
  if (!line) return null;
  const cols = line.split(",");
  return { impressions: Number(cols[impressionsIdx]) || 0, ctr: Number(cols[ctrIdx]) || 0 };
}

/**
 * CTR hiển thị (thumbnail impressions → click) trung bình có trọng số theo impressions, gộp các report ngày gần nhất
 * trong `days` ngày của job reach. Job vừa tạo chưa có report nào (Google sinh report đầu tiên sau tối đa 48 giờ)
 * hoặc kênh/video chưa có đủ số liệu → `null`.
 */
async function reachCtr(channel: string, videoId: string, days: number): Promise<number | null> {
  const token = await channelToken(channel);
  const jobId = await ensureReportingJob(channel, token);
  if (!jobId) return null;
  const reportsPage = await reportingGet<{ reports?: ReportingReportFile[] }>(channel, token, `/jobs/${jobId}/reports`);
  const recent = [...(reportsPage?.reports ?? [])].sort((a, b) => b.startTime.localeCompare(a.startTime)).slice(0, days);
  let impressions = 0;
  let weightedCtr = 0;
  for (const report of recent) {
    const csv = await downloadReportCsv(channel, token, report.downloadUrl);
    const row = csv ? reachRowFor(csv, videoId) : null;
    if (!row) continue;
    impressions += row.impressions;
    weightedCtr += row.impressions * row.ctr;
  }
  return impressions > 0 ? weightedCtr / impressions : null;
}

/**
 * Số liệu tổng quan của 1 video trong `days` ngày gần nhất: lượt xem, % xem trung bình, thời gian xem trung bình,
 * và CTR hiển thị (qua YouTube Reporting API, có thể `null` nếu report reach chưa sẵn). Token thiếu quyền Analytics
 * ở report chính → `null` (kiểm `needsReconnect(channel)`), không gọi tiếp report CTR.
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
    impressionsCtr: await reachCtr(channel, videoId, days).catch(() => null),
  };
}
