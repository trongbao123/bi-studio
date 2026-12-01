/**
 * Đo tốc độ đoàn phim AI (spec §9) — hàm THUẦN, không I/O: gộp `crew_jobs` theo vai trong `days` ngày gần nhất
 * thành số liệu Command Center/Nhân sự dùng (thời gian mỗi vai, tỉ lệ bị trả về, nút thắt). `pipeline/crew/
 * daily-brief.ts` đọc `crew_jobs` thật rồi gọi hàm này; file này không chạm DB.
 *
 * `aiQcSkipRate` — vai `qc` (`pipeline/crew/revision.ts`) chỉ ghi `score`/`summary` vào mỗi lượt, KHÔNG ghi
 * `output.aiCoverage`: khi `scoreVideo` (`src/lib/crew/qc-score.ts`) không có cửa sổ nào được QC AI xem
 * (`aiCoverage === 0`) thì `score` luôn `null` (xem TSDoc `scoreVideo`) — đây là dấu hiệu DUY NHẤT hiện có
 * trong `crew_jobs` cho "QC AI bị skip hoàn toàn một lượt". Hàm chỉ xét lượt `done` (`score === null` → skip)
 * và `skipped` (luôn skip) làm mẫu số/tử số; lượt `failed` là QC MÁY/hạ tầng sập giữa chừng (lỗi `patch`/
 * `rerender`/mạng — xem `pipeline/crew/revision.ts`), KHÔNG nói lên gì về việc QC AI có soát hay không nên bị
 * LOẠI HẲN khỏi cả tử số và mẫu số (review round 1: tính `failed` là skip làm lẫn "AI không soát" với "hạ tầng
 * sập"). Không phân biệt được "skip MỘT PHẦN" (vài cửa sổ trong lượt vẫn được QC AI xem, `aiCoverage` 0 < x < 1)
 * vì giá trị đó không được lưu lại ở tầng `crew_jobs`.
 */
import type { CrewJob } from "@/db/schema";
import { CREW_ROLE_IDS, type CrewRoleId } from "./roster";

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

/** Số liệu tốc độ một vai trong khoảng ngày đang xét. */
export type CrewRoleStats = { jobs: number; avgMinutes: number; returnRate: number; avgScore: number | null };

export type CrewStats = {
  byRole: Record<CrewRoleId, CrewRoleStats>;
  /** Vai có tổng thời gian làm việc lớn nhất trong khoảng ngày đang xét — hoà thì vai có `returnRate` cao hơn thắng. `null` khi không vai nào có lượt việc. */
  bottleneck: CrewRoleId | null;
  /** Tỉ lệ lượt `qc` đã xong mà QC AI không soát được gì (xem ghi chú đầu file) — `0` khi không có lượt `qc` nào đã xong. */
  aiQcSkipRate: number;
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

/** Trạng thái `qc` nói lên được việc QC AI có soát hay không — `failed` (hạ tầng sập) bị loại, xem ghi chú đầu file. */
const QC_SKIP_ELIGIBLE_STATUSES: ReadonlySet<CrewJob["status"]> = new Set(["done", "skipped"]);

/** Lượt `qc` ĐÃ XONG (loại `failed`) mà QC AI không soát được gì (xem ghi chú đầu file). */
function qcAiSkipped(job: CrewJob): boolean {
  if (job.status === "skipped") return true;
  return job.status === "done" && job.score == null;
}

function aiQcSkipRateOf(jobs: CrewJob[]): number {
  const eligible = jobs.filter((job) => job.role === QC_ROLE && QC_SKIP_ELIGIBLE_STATUSES.has(job.status));
  if (eligible.length === 0) return 0;
  return eligible.filter(qcAiSkipped).length / eligible.length;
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

  return { byRole, bottleneck: bottleneckOf(aggregates), aiQcSkipRate: aiQcSkipRateOf(windowed), leadTimeHours: leadTimeHoursOf(windowed, jobs) };
}
