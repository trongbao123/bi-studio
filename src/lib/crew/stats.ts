/**
 * Đo tốc độ đoàn phim AI (spec §9) — hàm THUẦN, không I/O: gộp `crew_jobs` theo vai trong `days` ngày gần nhất
 * thành số liệu Command Center/Nhân sự dùng (thời gian mỗi vai, tỉ lệ bị trả về, nút thắt). `pipeline/crew/
 * daily-brief.ts` đọc `crew_jobs` thật rồi gọi hàm này; file này không chạm DB.
 *
 * `aiQcSkipRate` — lượt `qc` (`pipeline/crew/revision.ts`, `recordQcOutcome`) ghi `output.aiCoverage` (tỉ lệ cửa sổ
 * QC AI đã xem) và `output.windowFailures` (lý do từng cửa sổ bị skip). Lượt skip hoàn toàn = `aiCoverage === 0`;
 * lượt cũ chưa có `aiCoverage` thì suy từ `done` + `score === null` (hoặc `skipped`). Mẫu số gồm `done`/`skipped`
 * và `returned` CÓ `aiCoverage`: QC không soát được AI thì video bị trả về/giữ lại nên lượt kết thúc ở `returned` —
 * loại `returned` khỏi mẫu (như trước) làm tỉ lệ chỉ còn phản ánh dữ liệu cũ, báo 100% dù đang không có lượt QC
 * nào mới. `failed` là QC MÁY/hạ tầng sập giữa chừng (lỗi `patch`/`rerender`/mạng) — KHÔNG nói lên việc QC AI có
 * soát hay không nên bị LOẠI khỏi cả tử số và mẫu số. Không phân biệt "skip MỘT PHẦN" (0 < `aiCoverage` < 1).
 */
import type { CrewJob } from "@/db/schema";
import { CREW_ROLE_IDS, type CrewRoleId } from "./roster";

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;
const PERCENT_SCALE = 100;

/** Số liệu tốc độ một vai trong khoảng ngày đang xét. */
export type CrewRoleStats = { jobs: number; avgMinutes: number; returnRate: number; avgScore: number | null };

export type CrewStats = {
  byRole: Record<CrewRoleId, CrewRoleStats>;
  /** Vai có tổng thời gian làm việc lớn nhất trong khoảng ngày đang xét — hoà thì vai có `returnRate` cao hơn thắng. `null` khi không vai nào có lượt việc. */
  bottleneck: CrewRoleId | null;
  /** Tỉ lệ lượt `qc` đã xong mà QC AI không soát được gì (xem ghi chú đầu file) — `0` khi không có lượt `qc` nào đã xong. */
  aiQcSkipRate: number;
  /** Số lượt `qc` đủ điều kiện làm mẫu số của `aiQcSkipRate` — để cảnh báo nói rõ "x/y lượt" thay vì chỉ một con số %. */
  aiQcSampled: number;
  /** Số lượt `qc` trong mẫu mà QC AI không soát được gì. */
  aiQcSkipped: number;
  /** Lý do hay gặp nhất trong `output.windowFailures` của các lượt bị skip — `null` khi lượt cũ không lưu lý do. */
  aiQcTopReason: string | null;
  /** Giờ trung bình từ lượt việc đầu tiên của video tới lượt `channel-manager` đăng xong — `null` khi không có video nào đủ cả hai mốc. */
  leadTimeHours: number | null;
};

/** Trạng thái coi là lượt `crew_jobs` ĐÃ XONG (không còn chờ) — lượt `running`/`queued` chưa có kết quả, không tính vào số liệu. */
const CONCLUDED_STATUSES: ReadonlySet<CrewJob["status"]> = new Set(["done", "returned", "failed", "skipped"]);

function average(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Số phút một lượt việc đã chạy — `null` khi lượt chưa có cả hai mốc (chưa xong hoặc chưa từng chạy). */
function minutesOf(job: CrewJob): number | null {
  if (!job.startedAt || !job.finishedAt) return null;
  return (job.finishedAt.getTime() - job.startedAt.getTime()) / MS_PER_MINUTE;
}

/** Số liệu của một vai + tổng phút (dùng để chọn nút thắt) — tổng phút không lộ ra ngoài `CrewRoleStats` vì so sánh tổng, không phải so trung bình. */
type RoleAggregate = { stats: CrewRoleStats; totalMinutes: number };

function aggregateRole(jobs: CrewJob[]): RoleAggregate {
  const concluded = jobs.filter((job) => CONCLUDED_STATUSES.has(job.status));
  const done = concluded.filter((job) => job.status === "done").length;
  const returned = concluded.filter((job) => job.status === "returned").length;
  const durations = jobs.map(minutesOf).filter((value): value is number => value !== null);
  const scores = jobs.map((job) => job.score).filter((value): value is number => value !== null && value !== undefined);
  const denominator = done + returned;
  return {
    stats: { jobs: jobs.length, avgMinutes: average(durations), returnRate: denominator === 0 ? 0 : returned / denominator, avgScore: scores.length === 0 ? null : average(scores) },
    totalMinutes: durations.reduce((sum, value) => sum + value, 0),
  };
}

/** Vai có tổng phút lớn nhất trong `aggregates` (chỉ xét vai có ít nhất 1 lượt việc) — hoà thì vai `returnRate` cao hơn thắng (spec §9). */
function bottleneckOf(aggregates: Record<CrewRoleId, RoleAggregate>): CrewRoleId | null {
  let best: CrewRoleId | null = null;
  for (const role of CREW_ROLE_IDS) {
    const candidate = aggregates[role];
    if (candidate.stats.jobs === 0) continue;
    if (best === null) {
      best = role;
      continue;
    }
    const current = aggregates[best];
    const betterByMinutes = candidate.totalMinutes > current.totalMinutes;
    const tiedByMinutes = candidate.totalMinutes === current.totalMinutes;
    if (betterByMinutes || (tiedByMinutes && candidate.stats.returnRate > current.stats.returnRate)) best = role;
  }
  return best;
}

const QC_ROLE: CrewRoleId = "qc";

/** Trạng thái `qc` có thể nói lên việc QC AI có soát hay không — `failed` (hạ tầng sập) bị loại, xem ghi chú đầu file. */
const QC_SKIP_ELIGIBLE_STATUSES: ReadonlySet<CrewJob["status"]> = new Set(["done", "returned", "skipped"]);

/** `output` của lượt `qc` (`recordQcOutcome` ở `pipeline/crew/revision.ts`) — chỉ đọc 2 trường stats cần. */
type QcJobOutput = { aiCoverage?: unknown; windowFailures?: unknown };

function qcOutputOf(job: CrewJob): QcJobOutput {
  return typeof job.output === "object" && job.output !== null ? (job.output as QcJobOutput) : {};
}

/**
 * Lượt `qc` có nằm trong mẫu không. `done`/`skipped` luôn có (dữ liệu cũ + lượt đạt chuẩn). `returned` chỉ
 * có khi `output.aiCoverage` đã được ghi: từ khi QC trả video về sản xuất/giữ lại bằng `returned`, lượt QC
 * không soát được AI nằm ở trạng thái này — nếu loại hẳn thì mẫu chỉ còn dữ liệu cũ và tỉ lệ sai sự thật.
 */
function isQcSkipSample(job: CrewJob): boolean {
  if (job.role !== QC_ROLE || !QC_SKIP_ELIGIBLE_STATUSES.has(job.status)) return false;
  return job.status !== "returned" || typeof qcOutputOf(job).aiCoverage === "number";
}

/** Lượt `qc` trong mẫu mà QC AI không soát được gì (xem ghi chú đầu file). */
function qcAiSkipped(job: CrewJob): boolean {
  if (job.status === "skipped") return true;
  const { aiCoverage } = qcOutputOf(job);
  if (typeof aiCoverage === "number") return aiCoverage === 0;
  return job.status === "done" && job.score == null;
}

/** Lý do cửa sổ QC bị skip hay gặp nhất qua các lượt bị skip — `null` khi không lượt nào lưu `windowFailures`. */
function topSkipReason(skipped: CrewJob[]): string | null {
  const counts = new Map<string, number>();
  for (const job of skipped) {
    const { windowFailures } = qcOutputOf(job);
    if (!Array.isArray(windowFailures)) continue;
    for (const failure of windowFailures) {
      const reason = (failure as { reason?: unknown } | null)?.reason;
      if (typeof reason === "string") counts.set(reason, (counts.get(reason) ?? 0) + 1);
    }
  }
  const [top] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return top ? top[0] : null;
}

type AiQcSkipSummary = Pick<CrewStats, "aiQcSkipRate" | "aiQcSampled" | "aiQcSkipped" | "aiQcTopReason">;

function aiQcSkipSummaryOf(jobs: CrewJob[]): AiQcSkipSummary {
  const sample = jobs.filter(isQcSkipSample);
  const skipped = sample.filter(qcAiSkipped);
  return { aiQcSkipRate: sample.length === 0 ? 0 : skipped.length / sample.length, aiQcSampled: sample.length, aiQcSkipped: skipped.length, aiQcTopReason: topSkipReason(skipped) };
}

/**
 * Câu cảnh báo QC AI bị skip — nói đúng số lượt và (nếu biết) lý do thật, không mặc định đổ cho quota Gemini
 * (skip còn do hết hạn đăng nhập, lỗi proxy…). Dùng chung cho Command Center và bản tin ngày.
 */
export function aiQcSkipWarning(stats: CrewStats, windowDays: number): string {
  const percent = (stats.aiQcSkipRate * PERCENT_SCALE).toFixed(0);
  const reason = stats.aiQcTopReason ? ` Lý do hay gặp: ${stats.aiQcTopReason}.` : " Mở lượt QC để xem lý do (quota Gemini, đăng nhập hết hạn, lỗi proxy…).";
  return `QC AI không soát được ${stats.aiQcSkipped}/${stats.aiQcSampled} lượt QC (${percent}%) trong ${windowDays} ngày qua.${reason}`;
}

const CHANNEL_MANAGER_ROLE: CrewRoleId = "channel-manager";

/**
 * Giờ từ lượt việc đầu tiên của một video (mốc gần nhất với "duyệt chương" có trong `crew_jobs` — bắt đầu
 * sản xuất) tới lượt `channel-manager` đăng xong, trung bình qua các video có lượt `channel-manager` đăng
 * xong TRONG `windowed` (khoảng `days` ngày). Mốc "lượt đầu tiên" tìm trong `allJobs` (KHÔNG cắt theo `days`)
 * — video sản xuất lâu hơn `days` ngày rồi mới đăng trong tuần này vẫn phải tính đủ lead time, không bị cắt
 * cụt vì lượt `writer` đầu tiên của nó rơi ra ngoài cửa sổ (review round 1). `allJobs` phải có đủ lịch sử các
 * video này — `pipeline/crew/daily-brief.ts` truy vấn bù theo `videoId` cho đúng những video vừa đăng.
 */
function leadTimeHoursOf(windowed: CrewJob[], allJobs: CrewJob[]): number | null {
  const publishedAt = new Map<number, Date>();
  for (const job of windowed) {
    if (job.role === CHANNEL_MANAGER_ROLE && job.status === "done" && job.finishedAt && job.videoId != null) publishedAt.set(job.videoId, job.finishedAt);
  }
  const hours: number[] = [];
  for (const [videoId, finishedAt] of publishedAt) {
    const starts = allJobs.filter((job) => job.videoId === videoId).map((job) => job.startedAt).filter((at): at is Date => at !== null);
    if (starts.length === 0) continue;
    hours.push((finishedAt.getTime() - Math.min(...starts.map((at) => at.getTime()))) / MS_PER_HOUR);
  }
  return hours.length === 0 ? null : average(hours);
}

/**
 * Thống kê đoàn phim trong `days` ngày gần nhất (tính theo `startedAt`, mặc định 7 ngày — §9): số liệu mỗi
 * vai, nút thắt, tỉ lệ QC AI bị skip, lead time duyệt chương → đăng. Lượt chưa từng `start` (không `startedAt`,
 * vd `queued`) không tính vào khoảng ngày (không có mốc để biết có "gần đây" hay không).
 */
export function crewStats(jobs: CrewJob[], days = 7): CrewStats {
  const cutoff = Date.now() - days * MS_PER_DAY;
  const windowed = jobs.filter((job) => job.startedAt !== null && job.startedAt.getTime() >= cutoff);

  const aggregates = {} as Record<CrewRoleId, RoleAggregate>;
  for (const role of CREW_ROLE_IDS) aggregates[role] = aggregateRole(windowed.filter((job) => job.role === role));

  const byRole = {} as Record<CrewRoleId, CrewRoleStats>;
  for (const role of CREW_ROLE_IDS) byRole[role] = aggregates[role].stats;

  return { byRole, bottleneck: bottleneckOf(aggregates), ...aiQcSkipSummaryOf(windowed), leadTimeHours: leadTimeHoursOf(windowed, jobs) };
}
