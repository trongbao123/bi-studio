import type { CrewJob } from "@/db/schema";
import type { CrewRoleId, Department } from "@/lib/crew/roster";

export type WorkforceRow = {
  id: CrewRoleId;
  title: string;
  department: Department;
  departmentLabel: string;
  primaryAi: string;
  fallbackAi?: string | null;
  queued?: number;
  failed7d?: number;
  currentWorker: string | null;
  active: boolean;
  jobs7d: number;
  bottleneck: boolean;
  issue?: "failed" | "returned";
  issueRunId?: number;
  latestRecordedRunId?: number;
  averageSeconds?: number | null;
  successes?: number;
  attempts?: number;
  currentJob?: { id: number; videoId: number | null; title: string | null; summary: string | null; startedAt?: string | null };
};

const DEPARTMENT_ORDER: readonly Department[] = [
  "management", "development", "production", "post", "growth", "engineering",
];

export type WorkforceStatus = (typeof WORKFORCE_STATUSES)[number];

type WorkforceFilters = { search: string; status: WorkforceStatus };

function searchKey(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("đ", "d").trim();
}

/** Tìm theo vai, phòng ban và AI trong cùng tập trạng thái đang chọn. */
export function filterWorkforce(rows: readonly WorkforceRow[], { search, status }: WorkforceFilters): WorkforceRow[] {
  const query = searchKey(search);
  return rows.filter((row) => {
    if (status === "problem" && !row.issue) return false;
    if ((status === "active" || status === "idle") && row.active !== (status === "active")) return false;
    return [row.title, row.id, row.departmentLabel, row.primaryAi, row.fallbackAi ?? "", row.currentWorker ?? ""]
      .some((value) => searchKey(value).includes(query));
  });
}

/** Trạng thái hoạt động chỉ đến từ lượt đang chạy, kể cả khi lượt chưa ghi model. */
export function observedRoleActivity(job?: Pick<CrewJob, "model" | "status">): Pick<WorkforceRow, "active" | "currentWorker"> {
  if (job?.status !== "running") return { active: false, currentWorker: null };
  return { active: true, currentWorker: job.model };
}

/** Tỉ lệ theo các lượt có kết quả trong lịch sử được xem. Lượt bỏ qua chưa đánh giá được. */
export function recentSuccessRatio(statuses: readonly CrewJob["status"][]): { successful: number; attempts: number } | null {
  const successful = statuses.filter((status) => status === "done").length;
  const unsuccessful = statuses.filter((status) => status === "returned" || status === "failed").length;
  const attempts = successful + unsuccessful;
  return attempts ? { successful, attempts } : null;
}

export const WORKFORCE_VIEWS = ["roles", "live", "table", "cards", "org"] as const;
export const WORKFORCE_STATUSES = ["all", "active", "problem", "idle"] as const;
export const WORKFORCE_SORTS = ["activity", "role", "jobs", "duration"] as const;

export type WorkforceControls = WorkforceFilters & {
  view: (typeof WORKFORCE_VIEWS)[number];
  sort: (typeof WORKFORCE_SORTS)[number];
};

/** Existing role, inspector and filter URLs must reopen the workforce matrix. */
export function opensWorkforceMatrix(params: Record<string, unknown>): boolean {
  return ["view", "role", "panel", "status", "sort", "q", "run", "tab"].some(key => key in params);
}

export function readWorkforceControls(params: Pick<URLSearchParams, "get">): WorkforceControls {
  return {
    search: params.get("q") ?? "",
    status: WORKFORCE_STATUSES.find((value) => value === params.get("status")) ?? "all",
    view: WORKFORCE_VIEWS.find((value) => value === params.get("view")) ?? "roles",
    sort: WORKFORCE_SORTS.find((value) => value === params.get("sort")) ?? "activity",
  };
}

export function workforceRoleUrl(params: Pick<URLSearchParams, "toString">, role: CrewRoleId): string {
  const next = new URLSearchParams(params.toString());
  if (next.get("role") !== role) {
    next.delete("tab");
    next.delete("run");
  }
  next.set("role", role);
  return `/studio/crew?${next}`;
}

export function workforceSelection(selected: ReadonlySet<CrewRoleId>, rows: readonly Pick<WorkforceRow, "id">[]): CrewRoleId[] {
  return rows.filter(({ id }) => selected.has(id)).map(({ id }) => id);
}

export function sortWorkforce(rows: WorkforceRow[], sort: WorkforceControls["sort"]): WorkforceRow[] {
  return rows.toSorted((a, b) => {
    if (sort === "jobs" && a.jobs7d !== b.jobs7d) return b.jobs7d - a.jobs7d;
    if (sort === "duration" && a.averageSeconds !== b.averageSeconds) {
      return (b.averageSeconds ?? -1) - (a.averageSeconds ?? -1);
    }
    if (sort === "activity" && a.active !== b.active) return Number(b.active) - Number(a.active);
    if (sort === "activity") {
      if (Boolean(a.issue) !== Boolean(b.issue)) return Number(Boolean(b.issue)) - Number(Boolean(a.issue));
      if (a.bottleneck !== b.bottleneck) return Number(b.bottleneck) - Number(a.bottleneck);
      if (a.department !== b.department) return DEPARTMENT_ORDER.indexOf(a.department) - DEPARTMENT_ORDER.indexOf(b.department);
    }
    return a.title.localeCompare(b.title, "vi");
  });
}

export type WorkforceLiveRun = {
  id: number;
  role: CrewRoleId;
  status: "running" | "queued";
  percent: number | null;
  model: string | null;
  title: string | null;
  summary: string | null;
};

/** Prefer the measured bottleneck if active, then the earliest observed start among active role attempts. */
export function defaultWorkforceRun(rows: readonly WorkforceRow[]): { roleId: CrewRoleId; runId: string } | undefined {
  const active = rows.flatMap((row) => row.active && row.currentJob ? [{ row, job: row.currentJob }] : []);
  active.sort((a, b) => {
    if (a.row.bottleneck !== b.row.bottleneck) return Number(b.row.bottleneck) - Number(a.row.bottleneck);
    if (a.job.startedAt && b.job.startedAt) return a.job.startedAt.localeCompare(b.job.startedAt) || a.job.id - b.job.id;
    if (Boolean(a.job.startedAt) !== Boolean(b.job.startedAt)) return a.job.startedAt ? -1 : 1;
    return a.job.id - b.job.id;
  });
  const first = active[0];
  if (first) return { roleId: first.row.id, runId: String(first.job.id) };
}

type ImageRunProgress = {
  attemptId: number;
  snapshot: unknown;
  runUrl: string | null;
  videoRunUrl: string | null;
  step: unknown;
};

/** A running image attempt can show the image step only when the snapshot written with the counters identifies that exact attempt. */
export function observedImageRunPercent({ attemptId, snapshot, runUrl, videoRunUrl, step }: ImageRunProgress): number | null {
  if (!runUrl || runUrl !== videoRunUrl || !step || typeof step !== "object") return null;
  if (!snapshot || typeof snapshot !== "object") return null;
  const origin = snapshot as { runUrl?: unknown; imageJobId?: unknown };
  if (origin.runUrl !== runUrl || origin.imageJobId !== attemptId) return null;
  const { state, long, short } = step as { state?: unknown; long?: unknown; short?: unknown };
  if (state !== "run") return null;

  let done = 0;
  let total = 0;
  for (const part of [long, short]) {
    if (!part || typeof part !== "object") continue;
    const progress = part as { total?: unknown; done?: unknown };
    if (typeof progress.total !== "number" || typeof progress.done !== "number") return null;
    if (!Number.isSafeInteger(progress.total) || !Number.isSafeInteger(progress.done) || progress.done < 0 || progress.total < progress.done) return null;
    done += progress.done;
    total += progress.total;
  }
  return total > 0 ? Math.round((done / total) * 100) : null;
}
