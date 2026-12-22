import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { loadCallLog, loadKaggleQuota } from "@/lib/ai/trace-query";
import { AiCallOutcome } from "@/lib/ai/call-log";
import { TraceRange } from "@/lib/ai/trace-model";
import { roleOfJob } from "@/lib/ai/trace-view";
import { describeJobRoute, loadJobOverrides, resolveJobChain, type JobOverrides } from "@/lib/ai/job-routing";
import { jobById } from "@/lib/ai/jobs";
import { loadPlanLimits } from "@/lib/ai/plan-limits-store";
import { buildQuotaRows, type QuotaRow } from "@/lib/ai/quota-rows";
import { IMAGE_PROVIDERS, IMAGE_ROUTING_KEY, normalizeImageRouting } from "@/lib/ai/routing";
import { loadCrewOverrides, roleEnabled, type CrewOverrides } from "./overrides";
import { crewRosterOverview, recentCrewActivity, type CrewActivity } from "./queries";
import { loadQcThresholds } from "./qc-score";
import { CREW_ROLE_IDS, roleById, type CrewRoleId } from "./roster";
import { isProviderLimited, roleThreshold } from "./team-facts";
import type { RoleChain, RoleFacts } from "./team-model";
import { workforceExecutionOverview } from "./workforce-query";

/** Mili giây trong một giờ. */
const MS_PER_HOUR = 3_600_000;

/** Số lượt gọi tối đa hiển thị cho việc "hoạt động gần đây". */
const ACTIVITY_LIMIT = 8;

/** Số hàng chờ hiển thị. */
const QUEUE_ROWS_LIMIT = 4;

/** Một dòng hàng chờ. */
export type QueueRow = {
  /** Id vai có việc đang chờ. */
  role: CrewRoleId;
  /** Số việc đang chờ. */
  queued: number;
};

/** Dữ liệu đã đọc cho trang Đội AI. */
export type TeamData = {
  /** Sự thật từng vai. */
  facts: RoleFacts[];
  /** Hàng chờ theo vai, nhiều nhất trước. */
  queue: QueueRow[];
  /** Số video chờ duyệt/giữ lại. */
  blockedVideos: number;
  /** Hoạt động gần đây của đội. */
  activity: CrewActivity[];
  /** Hạn mức từng nguồn. */
  quotas: QuotaRow[];
};

/**
 * Nhãn các nguồn vẽ ảnh theo cài đặt "AI vẽ ảnh", theo thứ tự thử.
 * @returns nhãn từng nguồn
 */
export async function loadImageRouteLabels(): Promise<string[]> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, IMAGE_ROUTING_KEY));
  const routes = normalizeImageRouting(row?.value);
  const labelOf = (provider: string) => IMAGE_PROVIDERS.find((item) => item.id === provider)?.label ?? provider;

  return routes.map((route) => labelOf(route.provider));
}

/**
 * Chuỗi vẽ ảnh dạng nguồn chính + số dự phòng.
 * @returns chuỗi của Họa sĩ vẽ ảnh
 */
async function imageChain(): Promise<RoleChain> {
  const labels = await loadImageRouteLabels();

  return { primary: labels[0], fallbackCount: labels.length - 1 };
}

/**
 * Chuỗi AI hiệu lực của vai theo việc đầu tiên của vai; việc local hiện engine, vai không có việc thì null.
 * @param id - id vai
 * @param jobOverrides - ghi đè chuỗi AI
 * @param image - chuỗi vẽ ảnh (cho Image Artist)
 * @returns chuỗi của vai hoặc null
 */
function chainOfRole(id: CrewRoleId, jobOverrides: JobOverrides, image: RoleChain): RoleChain | null {
  if (id === "image-artist") return image;

  const [firstJob] = roleById(id).jobs;
  if (!firstJob) return null;

  const chain = resolveJobChain(firstJob, jobOverrides);
  if (chain.localEngine) return { primary: `Máy nhà · ${chain.localEngine}`, fallbackCount: 0 };

  const [primary] = chain.routes;

  return primary ? { primary: describeJobRoute(primary), fallbackCount: chain.routes.length - 1 } : null;
}

/**
 * Nhà cung cấp chính của vai theo việc đầu tiên (để biết hết lượt).
 * @param id - id vai
 * @param jobOverrides - ghi đè chuỗi AI
 * @returns nhà cung cấp, hoặc null khi vai không có chuỗi văn bản
 */
function primaryProviderOf(id: CrewRoleId, jobOverrides: JobOverrides) {
  const [firstJob] = roleById(id).jobs;
  if (!firstJob || jobById(firstJob).kind !== "text") return null;

  const [primary] = resolveJobChain(firstJob, jobOverrides).routes;

  return primary ? primary.provider : null;
}

/**
 * Thông điệp lỗi gần nhất theo vai trong 24 giờ qua, từ nhật ký lượt gọi.
 * @param now - mốc "bây giờ"
 * @returns bảng vai → thông điệp
 */
async function latestErrorByRole(now: Date): Promise<Map<CrewRoleId, string>> {
  const { calls } = await loadCallLog(TraceRange.Day, now);
  const dayAgo = now.getTime() - 24 * MS_PER_HOUR;
  const latest = new Map<CrewRoleId, { at: number; message: string }>();
  for (const call of calls) {
    const role = roleOfJob(call.job);
    const isRecentFailure = role !== null && call.outcome !== AiCallOutcome.Ok && call.errorMessage !== null && call.at.getTime() > dayAgo;
    if (!isRecentFailure) continue;

    const known = latest.get(role);
    if (!known || call.at.getTime() > known.at) latest.set(role, { at: call.at.getTime(), message: call.errorMessage as string });
  }

  const messages = new Map<CrewRoleId, string>();
  for (const [role, { message }] of latest) messages.set(role, message);

  return messages;
}

/**
 * Đọc sự thật của mọi vai + hàng chờ, hoạt động và hạn mức cho trang Đội AI.
 * @param now - mốc "bây giờ"
 * @param withQuota - đọc cả giờ GPU Kaggle (hồ sơ một vai không cần)
 * @returns dữ liệu trang
 */
export async function loadTeamData(now = new Date(), withQuota = true): Promise<TeamData> {
  const kaggleQuota = withQuota ? loadKaggleQuota() : Promise.resolve(null);
  const [overrides, jobOverrides, overview, roster, plan, kaggle, activity, errors, image, qc] = await Promise.all([
    loadCrewOverrides(),
    loadJobOverrides(true),
    workforceExecutionOverview(),
    crewRosterOverview(),
    loadPlanLimits(),
    kaggleQuota,
    recentCrewActivity(ACTIVITY_LIMIT),
    latestErrorByRole(now),
    imageChain(),
    loadQcThresholds(),
  ]);
  const facts = CREW_ROLE_IDS.map((id) => roleFacts({ id, overrides, jobOverrides, overview, scoreOf: roster.stats.byRole[id].avgScore, plan, now, errors, image, qcPass: qc.pass }));
  const waiting = [...overview.queuedByRole.entries()].filter(([, queued]) => queued > 0);
  const busiestFirst = waiting.sort((a, b) => b[1] - a[1]).slice(0, QUEUE_ROWS_LIMIT);
  const toQueueRow = ([role, queued]: [string, number]): QueueRow => ({ role: role as CrewRoleId, queued });
  const queue = busiestFirst.map(toQueueRow);

  return { facts, queue, blockedVideos: overview.blockedVideoCount, activity, quotas: buildQuotaRows({ plan, kaggle }) };
}

/** Đầu vào dựng sự thật một vai. */
type RoleFactsInput = {
  /** Id vai. */
  id: CrewRoleId;
  /** Ghi đè bật/tắt vai. */
  overrides: CrewOverrides;
  /** Ghi đè chuỗi AI. */
  jobOverrides: JobOverrides;
  /** Tổng quan thực thi. */
  overview: Awaited<ReturnType<typeof workforceExecutionOverview>>;
  /** Điểm TB 7 ngày của vai. */
  scoreOf: number | null;
  /** Snapshot các gói. */
  plan: Awaited<ReturnType<typeof loadPlanLimits>>;
  /** Mốc "bây giờ". */
  now: Date;
  /** Thông điệp lỗi gần nhất theo vai. */
  errors: Map<CrewRoleId, string>;
  /** Chuỗi vẽ ảnh. */
  image: RoleChain;
  /** Ngưỡng QC đạt từ cài đặt. */
  qcPass: number;
};

/**
 * Sự thật đã đo của một vai.
 * @param ctx - dữ liệu đã đọc cho vai
 * @returns sự thật để dựng thẻ
 */
function roleFacts(ctx: RoleFactsInput): RoleFacts {
  const running = ctx.overview.runningByRole.get(ctx.id);
  const outcome = ctx.overview.outcomeByRole.get(ctx.id);
  const weekly = ctx.overview.weeklyByRole.get(ctx.id);
  const threshold = roleThreshold(ctx.id, { qcPass: ctx.qcPass });
  const provider = primaryProviderOf(ctx.id, ctx.jobOverrides);
  const limited = provider !== null && isProviderLimited(provider, ctx.plan, ctx.now);
  const runningWork = running ? { title: running.title ?? null, summary: running.summary ?? null, startedAt: running.startedAt ?? null } : null;
  const facts: RoleFacts = {
    id: ctx.id,
    enabled: roleEnabled(ctx.id, ctx.overrides),
    running: runningWork,
    lastOutcome: outcome?.status ?? null,
    issueNote: ctx.errors.get(ctx.id) ?? null,
    limited,
    done7d: weekly?.successes ?? 0,
    failed7d: outcome?.failed7d ?? 0,
    avgScore: ctx.scoreOf,
    threshold: threshold?.value ?? null,
    thresholdNote: threshold?.note ?? null,
    chain: chainOfRole(ctx.id, ctx.jobOverrides, ctx.image),
  };

  return facts;
}
