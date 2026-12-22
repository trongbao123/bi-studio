import { DailyViewsReportColumn } from "./enums/DailyViewsReportColumn.enum";
import { YoutubeAuthError, channelToken, clearNeedsReconnect, getReportingJobId, isInsufficientScopeError, markNeedsReconnect, saveReportingJobId } from "./youtube";

const REPORTS_API = "https://youtubeanalytics.googleapis.com/v2/reports";
/** Report retention cần khoảng ngày rộng để lấy cả video cũ — YouTube Analytics không có API "từ lúc đăng". */
const RETENTION_START_DATE = "2015-01-01";
const MS_PER_DAY = 86_400_000;
/** Google trả 403 khi token thiếu scope (vd chưa có yt-analytics.readonly). */
const HTTP_FORBIDDEN = 403;
/** Chặn trần 1 lượt gọi — cron chạy tuần tự nhiều video, 1 lượt treo không được kéo cả lô quá `maxDuration`. */
const FETCH_TIMEOUT_MS = 15_000;
/** Loại nội dung KHÔNG tính vào mốc kiếm tiền (giờ xem 12 tháng) — Shorts có quy định YPP riêng, ngưỡng khác. */
const EXCLUDED_FROM_MONETIZABLE_WATCH_TIME = "SHORTS";

/** Một điểm trên đường cong giữ chân: tỉ lệ thời gian video đã trôi qua và tỉ lệ người xem còn ở lại. */
export type RetentionPoint = { ratio: number; watch: number; relative: number };
export type VideoStats = { views: number; avgViewPercentage: number; avgViewDuration: number; impressions: number | null; impressionsCtr: number | null };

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
  const details = body.error as {message?: string; details?: {reason?: string}[]} | undefined;
  const reason = details?.details?.find(item => item.reason)?.reason;
  throw new Error(`YouTube API ${response.status} ${reason ?? ""} ${details?.message ?? ""}`.trim());
}

/**
 * Gọi `reports` của YouTube Analytics API v2 cho 1 kênh (dùng cho retention + views/%/thời gian xem — KHÔNG hỗ trợ
 * `impressions`/`impressionsClickThroughRate`, 2 cột đó chỉ có ở YouTube Reporting API, xem `reachCtr`).
 * Token thiếu scope `yt-analytics.readonly` (403 insufficientPermissions) → đánh dấu kênh cần kết nối lại, trả `null`.
 */
async function fetchReport(channel: string, params: Record<string, string>): Promise<AnalyticsReport | null> {
  const token = await channelToken(channel);
  const url = `${REPORTS_API}?${new URLSearchParams({ ids: "channel==MINE", ...params })}`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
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
  const columns = report.columnHeaders?.map(column => column.name) ?? [];
  return (report.rows ?? []).flatMap(row => {
    const ratio = row[columns.indexOf("elapsedVideoTimeRatio")];
    const watch = row[columns.indexOf("audienceWatchRatio")];
    const relative = row[columns.indexOf("relativeRetentionPerformance")];
    if (!isMeasurement(ratio) || ratio > 1 || !isMeasurement(watch) || !isMeasurement(relative)) return [];
    return [{ ratio, watch, relative }];
  });
}

function isMeasurement(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export async function viewerDemographics(channel: string, videoId: string) {
  const today = new Date();
  const report = await fetchReport(channel, {
    startDate: isoDate(new Date(today.getTime() - 27 * MS_PER_DAY)), endDate: isoDate(today),
    dimensions: "ageGroup,gender", metrics: "viewerPercentage", filters: `video==${videoId}`,
  });
  if (!report) return null;
  const columns = report.columnHeaders?.map(column => column.name) ?? [];
  return (report.rows ?? []).flatMap(row => {
    const age = row[columns.indexOf("ageGroup")];
    const gender = row[columns.indexOf("gender")];
    const percent = row[columns.indexOf("viewerPercentage")];
    if (typeof age !== "string" || typeof gender !== "string" || !isMeasurement(percent) || percent > 100) return [];
    return [{ age, gender, percent }];
  });

}

// --- CTR hiển thị (thumbnail impressions → click) qua YouTube Reporting API ---------------------------------------
// YouTube Analytics API v2 `reports` KHÔNG có `impressions`/`impressionsClickThroughRate` (đã kiểm docs
// developers.google.com/youtube/analytics/metrics — không có 2 cột này). CTR hiển thị chỉ có ở report
// `channel_reach_basic_a1` của YouTube Reporting API (cùng scope yt-analytics.readonly), tải theo job + CSV ngày.

const REPORTING_API = "https://youtubereporting.googleapis.com/v1";
/**
 * Report "reach" theo video/ngày — dimensions `date, channel_id, video_id`, metrics `video_thumbnail_impressions`,
 * `video_thumbnail_impressions_ctr` (developers.google.com/youtube/reporting/v1/reports/channel_reports, kiểm 2026-12-02:
 * đúng 3 dimension trên, không có country/device/live_or_on_demand). Vẫn gộp theo TẤT CẢ dòng khớp `video_id` trong
 * mỗi CSV (không giả định đúng 1 dòng/video/ngày) — phòng Google đổi report thêm dimension sau này.
 */
const REACH_REPORT_TYPE = "channel_reach_basic_a1";
/**
 * `video_thumbnail_impressions_ctr` docs tả là "percentage" nhưng công thức cho là "clicks divided by impressions"
 * (developers.google.com/youtube/reporting/v1/reports/metrics, kiểm 2026-12-02) → giá trị CSV thực tế là PHÂN SỐ
 * 0–1 (đúng công thức), không phải 0–100. Nhân hệ số này để chuẩn hoá về PERCENT khi trả ra `videoStats`.
 */
const CTR_PERCENT_SCALE = 100;

type ReportingJob = { id: string; reportTypeId: string };
type ReportingReportFile = { id: string; startTime: string; createTime: string; downloadUrl: string };

/** GET tới Reporting API; cùng quy tắc 403 insufficientPermissions như `fetchReport`. */
async function reportingGet<T>(channel: string, token: string, path: string): Promise<T | null> {
  const response = await fetch(`${REPORTING_API}${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  const body = (await response.json().catch(() => ({}))) as T & { error?: unknown };
  if (!(await guardScopedResponse(channel, response, body))) throw new YoutubeAuthError("YouTube Reporting requires authorization.");
  return body;
}

async function createReportingJob(channel: string, token: string): Promise<string | null> {
  const jobResponse = await fetch(`${REPORTING_API}/jobs`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ reportTypeId: REACH_REPORT_TYPE, name: `reach-${channel}` }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const body = (await jobResponse.json().catch(() => ({}))) as ReportingJob & { error?: unknown };
  if (!jobResponse.ok && !isInsufficientScopeError(body)) {
    // A competing request may have created the job after our first jobs.list.
    const existing = await reportingGet<{ jobs?: ReportingJob[] }>(channel, token, "/jobs");
    const concurrent = existing?.jobs?.find(job => job.reportTypeId === REACH_REPORT_TYPE);
    if (concurrent) return concurrent.id;
  }
  if (!(await guardScopedResponse(channel, jobResponse, body))) return null;
  return body.id;
}

/** Job reach đã có cho kênh (DB → danh sách job thật → tạo mới); lưu lại để không tạo job lặp mỗi lần gọi. */
async function ensureReportingJob(channel: string, token: string, createIfMissing: boolean): Promise<string | null> {
  const saved = await getReportingJobId(channel, REACH_REPORT_TYPE);
  if (saved) return saved;
  const existingJobs = await reportingGet<{ jobs?: ReportingJob[] }>(channel, token, "/jobs");
  if (existingJobs === null) return null;
  const jobId = existingJobs.jobs?.find((j) => j.reportTypeId === REACH_REPORT_TYPE)?.id ?? (createIfMissing ? await createReportingJob(channel, token) : null);
  if (jobId) await saveReportingJobId(channel, REACH_REPORT_TYPE, jobId);
  return jobId;
}

/** Mọi report của 1 job, theo hết các trang (`nextPageToken`). Mất quyền giữa chừng → dừng, trả phần đã có. */
async function listAllReports(channel: string, token: string, jobId: string): Promise<ReportingReportFile[]> {
  const all: ReportingReportFile[] = [];
  let pageToken: string | undefined;
  do {
    const query = pageToken ? `?pageToken=${encodeURIComponent(pageToken)}` : "";
    const page = await reportingGet<{ reports?: ReportingReportFile[]; nextPageToken?: string }>(channel, token, `/jobs/${jobId}/reports${query}`);
    if (page === null) break;
    all.push(...(page.reports ?? []));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return all;
}

/** Report bù dữ liệu cũ (backfill) có cùng `startTime` nhưng `id`/`createTime` mới hơn — giữ bản mới nhất mỗi ngày. */
function newestPerDay(reports: ReportingReportFile[]): ReportingReportFile[] {
  const byStartTime = new Map<string, ReportingReportFile>();
  for (const report of reports) {
    const existing = byStartTime.get(report.startTime);
    if (!existing || report.createTime > existing.createTime) byStartTime.set(report.startTime, report);
  }
  return [...byStartTime.values()];
}

/** Nhớ trong tiến trình theo `report.id` (nội dung 1 report không đổi) — nhiều video/lượt gọi cùng tiến trình không tải lại CSV. */
const csvByReportId = new Map<string, string | null>();

/** Số lần thử lại tối đa khi tải CSV gặp lỗi tạm thời (429/5xx/mạng/quá hạn). */
const CSV_MAX_RETRIES = 2;
/** Chờ trước lần thử lại thứ n = n × giá trị này (Reporting API hay 429/5xx khi tải liền nhiều report). */
const CSV_RETRY_BACKOFF_MS = 2_000;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_SERVER_ERROR = 500;
const BODY_LOG_CHARS = 200;

/** Lỗi tạm thời đáng thử lại: 429, 5xx (không thử lại 4xx khác — URL hết hạn/không có quyền thì thử lại cũng vậy). */
const isRetryableStatus = (status: number) => status === HTTP_TOO_MANY_REQUESTS || status >= HTTP_SERVER_ERROR;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Một lần GET `downloadUrl`; lỗi mạng/quá hạn trả `null` để bên gọi thử lại như lỗi tạm thời. */
async function fetchReportFile(token: string, url: string): Promise<Response | null> {
  try {
    return await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  } catch (error) {
    console.warn(`⚠ Reporting tải CSV lỗi mạng/quá hạn: ${error instanceof Error ? error.message : error}`);
    return null;
  }
}

/**
 * Tải nội dung CSV của 1 report (thiếu scope → ném `YoutubeAuthError`; lỗi khác → `null`, không chặn các report khác);
 * nhớ theo id để khỏi tải lại. Lỗi tạm thời (429/5xx/mạng) thử lại tối đa `CSV_MAX_RETRIES` lần; mọi lỗi cuối cùng đều
 * log status + đầu body để biết gốc (trước đây chỉ có "tải lỗi" không rõ vì sao).
 */
async function downloadReportCsv(channel: string, token: string, report: ReportingReportFile): Promise<string | null> {
  const cached = csvByReportId.get(report.id);
  if (cached !== undefined) return cached;
  let csv: string | null = null;
  for (let attempt = 0; attempt <= CSV_MAX_RETRIES; attempt++) {
    if (attempt > 0) await sleep(attempt * CSV_RETRY_BACKOFF_MS);
    const csvResponse = await fetchReportFile(token, report.downloadUrl);
    if (!csvResponse) continue;
    if (csvResponse.ok) {
      await clearNeedsReconnect(channel);
      csv = await csvResponse.text();
      break;
    }
    const raw = await csvResponse.text().catch(() => "");
    const body = (() => { try { return JSON.parse(raw) as { error?: unknown }; } catch { return {} as { error?: unknown }; } })();
    if (csvResponse.status === HTTP_FORBIDDEN && isInsufficientScopeError(body)) {
      await markNeedsReconnect(channel);
      throw new YoutubeAuthError("YouTube Reporting requires authorization.");
    }
    console.warn(`⚠ ${channel}: tải CSV report ${report.id} (${report.startTime}) → HTTP ${csvResponse.status} ${raw.slice(0, BODY_LOG_CHARS)}`);
    if (!isRetryableStatus(csvResponse.status)) break;
  }
  if (csv !== null) csvByReportId.set(report.id, csv);
  return csv;
}

/** Tổng impressions + CTR đã nhân trọng số (chưa chia) của TẤT CẢ dòng khớp `videoId` trong 1 CSV reach. */
type ReachAggregate = { impressions: number; weightedCtr: number };

/** Đọc CSV reach report theo TÊN cột ở dòng header (Reporting API không cam kết thứ tự cột), gộp mọi dòng khớp videoId. */
function reachRowsFor(csv: string, videoId: string): ReachAggregate | null {
  return parseReachDay(csv).get(videoId) ?? null;
}

function parseReachDay(csv: string): Map<string, ReachAggregate> {
  const totals = new Map<string, ReachAggregate>();
  const [header, ...lines] = csv.trim().split("\n");
  const columns = header.trim().split(",");
  const videoIdx = columns.indexOf("video_id");
  const impressionsIdx = columns.indexOf("video_thumbnail_impressions");
  const ctrIdx = columns.indexOf("video_thumbnail_impressions_ctr");
  if (videoIdx < 0 || impressionsIdx < 0 || ctrIdx < 0) return totals;
  for (const line of lines) {
    const cols = line.split(",");
    const id = cols[videoIdx];
    if (!id || !cols[ctrIdx]?.trim()) continue;
    const ctr = Number(cols[ctrIdx]);
    const impressions = Number(cols[impressionsIdx]);
    if (!isMeasurement(ctr) || ctr > 1 || !isMeasurement(impressions) || impressions === 0) continue;
    const prior = totals.get(id) ?? { impressions: 0, weightedCtr: 0 };
    totals.set(id, { impressions: prior.impressions + impressions, weightedCtr: prior.weightedCtr + impressions * ctr });
  }
  return totals;
}

/** Backfill every video with measured impressions from available daily Reach exports. */
export async function historicalChannelReach(channel: string) {
  const token = await channelToken(channel);
  const jobId = await ensureReportingJob(channel, token, true);
  if (!jobId) throw new YoutubeAuthError("Thiếu quyền báo cáo Reach.");
  const reports = newestPerDay(await listAllReports(channel, token, jobId)).sort((a,b) => a.startTime.localeCompare(b.startTime));
  const totals = new Map<string, ReachAggregate & { firstDay: string; lastDay: string }>();
  for (const report of reports) {
    const csv = await downloadReportCsv(channel, token, report);
    // Một ngày tải lỗi (Google hay trả hỏng report cũ) không được làm mất số của mọi ngày khác — bỏ ngày đó, báo log.
    if (csv === null) {
      console.warn(`⚠ ${channel}: bỏ qua báo cáo Reach ngày ${report.startTime} (tải lỗi)`);
      continue;
    }
    const day = report.startTime.slice(0, 10);
    for (const [id, measured] of parseReachDay(csv)) {
      const prior = totals.get(id) ?? { impressions: 0, weightedCtr: 0, firstDay: day, lastDay: day };
      totals.set(id, { impressions: prior.impressions + measured.impressions, weightedCtr: prior.weightedCtr + measured.weightedCtr, firstDay: prior.firstDay, lastDay: day });
    }
  }
  return totals;
}

/** CTR phân số (0–1, xem `CTR_PERCENT_SCALE`) + impressions, gộp trọng số qua các report ngày gần nhất trong `days` ngày. */
type ReachCtr = { impressions: number; ctrFraction: number };

/**
 * CTR hiển thị (thumbnail impressions → click) của 1 video, trung bình có trọng số theo impressions, gộp các report
 * ngày gần nhất trong `days` ngày của job reach. Job vừa tạo chưa có report nào (Google sinh report đầu tiên sau tối
 * đa 48 giờ) hoặc kênh/video chưa có đủ số liệu → `null`.
 */
async function reachCtr(channel: string, videoId: string, days: number, createIfMissing = true): Promise<ReachCtr | null> {
  const token = await channelToken(channel);
  const jobId = await ensureReportingJob(channel, token, createIfMissing);
  if (!jobId) return null;
  const reports = await listAllReports(channel, token, jobId);
  const recent = newestPerDay(reports)
    .sort((a, b) => b.startTime.localeCompare(a.startTime))
    .slice(0, days);
  let impressions = 0;
  let weightedCtr = 0;
  for (const report of recent) {
    const csv = await downloadReportCsv(channel, token, report);
    const aggregate = csv ? reachRowsFor(csv, videoId) : null;
    if (!aggregate) continue;
    impressions += aggregate.impressions;
    weightedCtr += aggregate.weightedCtr;
  }
  return impressions > 0 ? { impressions, ctrFraction: weightedCtr / impressions } : null;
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
  const reach = await reachCtr(channel, videoId, days).catch(() => null);
  return {
    views: columnValue(report, row, "views"),
    avgViewPercentage: columnValue(report, row, "averageViewPercentage"),
    avgViewDuration: columnValue(report, row, "averageViewDuration"),
    impressions: reach?.impressions ?? null,
    impressionsCtr: reach ? reach.ctrFraction * CTR_PERCENT_SCALE : null,
  };
}


/** Khoảng ngày của báo cáo lượt xem, dạng yyyy-mm-dd, gồm cả hai đầu. */
export interface ViewsDateRange {
  /** Ngày đầu. */
  startDate: string;
  /** Ngày cuối. */
  endDate: string;
}

/**
 * Lượt xem của một video trong khoảng ngày (gồm cả hai đầu).
 *
 * @param channel - Khoá kênh.
 * @param videoId - Id video YouTube.
 * @param range - Ngày đầu và ngày cuối dạng yyyy-mm-dd.
 * @returns Lượt xem; `null` khi token thiếu quyền Analytics.
 */
export async function videoViewsBetween(channel: string, videoId: string, range: ViewsDateRange): Promise<number | null> {
  const report = await fetchReport(channel, { startDate: range.startDate, endDate: range.endDate, metrics: DailyViewsReportColumn.Views, filters: `video==${videoId}` });
  if (!report) {
    return null;
  }

  const [row] = report.rows ?? [];
  if (!row) {
    return null;
  }

  return columnValue(report, row, DailyViewsReportColumn.Views);
}

/**
 * Tổng phút xem CẢ KÊNH (không lọc video) trong `days` ngày gần nhất — 1 lượt gọi duy nhất, dùng cho
 * tiến độ tới mốc kiếm tiền (giờ xem 12 tháng), KHÔNG gọi lặp theo từng video. Token thiếu quyền Analytics
 * → `null` (kiểm `needsReconnect(channel)` để hiện nút "Kết nối lại YouTube").
 */
export async function channelWatchMinutes(channel: string, days: number): Promise<number | null> {
  const endDate = new Date();
  const startDate = new Date(endDate.getTime() - days * MS_PER_DAY);
  // `dimensions=creatorContentType` (không filter) là cách CHẮC CHẮN có trên API thật — filter nhiều giá trị
  // cho cùng 1 dimension (vd `creatorContentType==VIDEO_ON_DEMAND,LIVE_STREAM`) chưa xác nhận được bằng 1 lượt
  // gọi thật. Cộng tay mọi dòng KHÁC Shorts thay vì phụ thuộc cú pháp OR-filter chưa kiểm chứng.
  const report = await fetchReport(channel, {
    startDate: isoDate(startDate),
    endDate: isoDate(endDate),
    dimensions: "creatorContentType",
    metrics: "estimatedMinutesWatched",
  });
  if (!report) return null;
  const columns = report.columnHeaders?.map(column => column.name) ?? [];
  const contentTypeIndex = columns.indexOf("creatorContentType");
  return (report.rows ?? []).reduce((total, row) => {
    if (contentTypeIndex !== -1 && row[contentTypeIndex] === EXCLUDED_FROM_MONETIZABLE_WATCH_TIME) return total;
    return total + columnValue(report, row, "estimatedMinutesWatched");
  }, 0);
}

/** Read at most seven available daily reach reports without starting a reporting job on a page view. */
export async function publishedThumbnailReach(channel: string, videoId: string) {
  return reachCtr(channel, videoId, 7, false);
}

export async function enableThumbnailReports(channel: string) {
  return ensureReportingJob(channel, await channelToken(channel), true);
}

type PublicationPeriod = 7 | 28 | null;

function publicationReportFilters(videoId: string, days: PublicationPeriod) {
  const end = new Date();
  return {
    startDate: days ? isoDate(new Date(end.getTime() - (days - 1) * MS_PER_DAY)) : RETENTION_START_DATE,
    endDate: isoDate(end), filters: `video==${videoId}`,
  };
}

/** Lượt xem theo nguồn trong cùng kỳ với báo cáo ngày của bản đăng. */
export async function publicationTraffic(channel: string, videoId: string, days: PublicationPeriod) {
  const report = await fetchReport(channel, {
    ...publicationReportFilters(videoId, days), dimensions: "insightTrafficSourceType", metrics: "views", sort: "-views",
  });
  if (!report) return null;
  const names = report.columnHeaders?.map(column => column.name) ?? [];
  return (report.rows ?? []).map(row => {
    const source = row[names.indexOf("insightTrafficSourceType")];
    const views = row[names.indexOf("views")];
    if (typeof source !== "string" || !isMeasurement(views)) throw new Error("Thiếu số đo nguồn truy cập.");
    return { source, views };
  });
}

/** Số đo từng ngày của đúng bản đăng, giữ riêng báo cáo trống và token thiếu quyền. */
export async function publicationDailyMetrics(channel: string, videoId: string, days: PublicationPeriod) {
  const report = await fetchReport(channel, {
    ...publicationReportFilters(videoId, days), dimensions: "day", sort: "day",
    metrics: "views,estimatedMinutesWatched,subscribersGained,subscribersLost",
  });
  if (!report) return null;
  const names = report.columnHeaders?.map(column => column.name) ?? [];
  return (report.rows ?? []).map(row => {
    const day = row[names.indexOf("day")];
    const [views, minutes, gained, lost] = ["views", "estimatedMinutesWatched", "subscribersGained", "subscribersLost"].map(name => row[names.indexOf(name)]);
    if (typeof day !== "string" || !isMeasurement(views) || !isMeasurement(minutes) || !isMeasurement(gained) || !isMeasurement(lost))
      throw new Error("YouTube trả về dòng báo cáo ngày thiếu số đo.");
    return { day, views, minutes, subscribers: gained - lost };
  });
}

/** Lượt xem của CẢ KÊNH trong một ngày. */
export type ChannelDailyView = {
  /** Ngày dạng "YYYY-MM-DD" theo múi giờ kênh. */
  day: string;
  /** Lượt xem cả kênh (gồm Short) trong ngày đó. */
  views: number;
};

/**
 * Đổi một dòng báo cáo thành lượt xem trong ngày; dòng thiếu ngày hoặc số đo thì ném lỗi, không điền 0 giả.
 *
 * @param row - Một dòng của báo cáo.
 * @param columnNames - Tên cột theo thứ tự `columnHeaders`.
 * @returns Ngày và lượt xem của dòng.
 */
function toChannelDailyView(row: (string | number)[], columnNames: string[]): ChannelDailyView {
  const day = row[columnNames.indexOf(DailyViewsReportColumn.Day)];
  const views = row[columnNames.indexOf(DailyViewsReportColumn.Views)];
  if (typeof day !== "string" || !isMeasurement(views)) {
    throw new Error("YouTube trả về dòng lượt xem theo ngày thiếu số đo.");
  }

  return { day, views };
}

/**
 * Lượt xem từng ngày của cả kênh (gồm Short) trong các ngày gần nhất, sắp tăng theo ngày. Ngày YouTube chưa có số
 * thì không có dòng.
 *
 * @param channel - Khoá kênh.
 * @param days - Số ngày gần nhất, tính cả hôm nay.
 * @returns Danh sách ngày/lượt xem; `null` khi token thiếu quyền Analytics. Dòng thiếu số thì ném lỗi.
 */
export async function channelDailyViews(channel: string, days: number): Promise<ChannelDailyView[] | null> {
  const endDate = new Date();
  const firstDayMs = endDate.getTime() - (days - 1) * MS_PER_DAY;
  const report = await fetchReport(channel, {
    startDate: isoDate(new Date(firstDayMs)),
    endDate: isoDate(endDate),
    dimensions: DailyViewsReportColumn.Day,
    metrics: DailyViewsReportColumn.Views,
    sort: DailyViewsReportColumn.Day,
  });
  if (!report) {
    return null;
  }

  const columnNames = report.columnHeaders?.map(column => column.name) ?? [];
  const rows = report.rows ?? [];
  const dailyViews = rows.map(row => toChannelDailyView(row, columnNames));

  return dailyViews;
}
