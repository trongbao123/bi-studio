import type { CrewJob } from "@/db/schema";
import { loadCallLog } from "@/lib/ai/trace-query";
import { TraceRange, type TraceCall } from "@/lib/ai/trace-model";
import { describeJobRoute, loadJobOverrides, resolveJobChain } from "@/lib/ai/job-routing";
import { jobById, type AiJobId } from "@/lib/ai/jobs";
import { loadCrewOverrides, primaryTextJob, type CrewOverrideEntry } from "./overrides";
import { recentJobsForRole, roleWeekStats } from "./queries";
import { roleById, type CrewRole, type CrewRoleId } from "./roster";
import type { CrewRoleStats } from "./stats";
import { loadImageRouteLabels, loadTeamData } from "./team-query";
import type { RoleFacts } from "./team-model";

/** Số lỗi gần đây hiển thị ở hồ sơ. */
const RECENT_ERRORS_LIMIT = 5;

/** Id vai vẽ ảnh. */
const IMAGE_ARTIST_ID = "image-artist";

/** Kết quả nhật ký rỗng cho vai không có việc AI. */
const EMPTY_LOG = { ok: true, calls: [], startedAt: null };

/** Một việc AI của vai kèm chuỗi hiệu lực. */
export type RoleJobRow = {
  /** Id việc. */
  id: AiJobId;
  /** Nhãn việc. */
  label: string;
  /** Các nguồn theo thứ tự thử; rỗng với việc local. */
  routes: string[];
  /** Engine cố định của việc local. */
  localEngine: string | null;
};

/** Dữ liệu hồ sơ một vai. */
export type RoleProfileData = {
  /** Hồ sơ trong sổ nhân sự. */
  role: CrewRole;
  /** Sự thật đã đo của vai. */
  facts: RoleFacts;
  /** Số liệu 7 ngày. */
  stats: CrewRoleStats;
  /** 20 việc gần nhất. */
  jobs: CrewJob[];
  /** Chuỗi nguồn của việc văn bản chính. */
  chain: string[];
  /** Việc AI của vai. */
  jobRows: RoleJobRow[];
  /** Ghi đè bật/tắt và trần clip. */
  override: CrewOverrideEntry | undefined;
  /** Lỗi gần đây của vai (từ nhật ký lượt gọi). */
  recentErrors: TraceCall[];
  /** Có đọc được nhật ký lượt gọi không. */
  logOk: boolean;
};

/**
 * Đọc toàn bộ dữ liệu hồ sơ một vai.
 * @param id - id vai
 * @returns dữ liệu hồ sơ
 */
export async function loadRoleProfile(id: CrewRoleId): Promise<RoleProfileData> {
  const role = roleById(id);
  const errorsOfRole = role.jobs.length === 0 ? Promise.resolve(EMPTY_LOG) : loadCallLog(TraceRange.Week, new Date(), { jobs: role.jobs, failedOnly: true, limit: RECENT_ERRORS_LIMIT });
  const [team, stats, jobs, overrides, jobOverrides, log] = await Promise.all([
    loadTeamData(new Date(), false),
    roleWeekStats(id),
    recentJobsForRole(id),
    loadCrewOverrides(),
    loadJobOverrides(true),
    errorsOfRole,
  ]);
  const facts = team.facts.find((item) => item.id === id) as RoleFacts;
  const primaryJob = primaryTextJob(id);
  const textChain = primaryJob ? resolveJobChain(primaryJob, jobOverrides).routes.map(describeJobRoute) : [];
  const chain = id === IMAGE_ARTIST_ID ? await loadImageRouteLabels() : textChain;
  const toRow = (job: AiJobId): RoleJobRow => {
    const resolved = resolveJobChain(job, jobOverrides);

    const row: RoleJobRow = { id: job, label: jobById(job).label, routes: resolved.routes.map(describeJobRoute), localEngine: resolved.localEngine ?? null };

    return row;
  };
  const recentErrors = log.calls.slice(0, RECENT_ERRORS_LIMIT);

  const jobRows = role.jobs.map(toRow);
  const profile: RoleProfileData = { role, facts, stats, jobs, chain, jobRows, override: overrides[id], recentErrors, logOk: log.ok };

  return profile;
}
