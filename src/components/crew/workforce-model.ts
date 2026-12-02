import type { CrewJob } from "@/db/schema";
import type { CrewRoleId, Department } from "@/lib/crew/roster";

export type WorkforceRow = {
  id: CrewRoleId;
  title: string;
  department: Department;
  departmentLabel: string;
  primaryAi: string;
  currentWorker: string | null;
  active: boolean;
  jobs7d: number;
  bottleneck: boolean;
};

export type WorkforceStatus = "all" | "active" | "idle";

type WorkforceFilters = { search: string; status: WorkforceStatus };

function searchKey(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("đ", "d").trim();
}

/** Tìm theo vai, phòng ban và AI trong cùng tập trạng thái đang chọn. */
export function filterWorkforce(rows: readonly WorkforceRow[], { search, status }: WorkforceFilters): WorkforceRow[] {
  const query = searchKey(search);
  return rows.filter((row) => {
    if (status !== "all" && row.active !== (status === "active")) return false;
    return [row.title, row.id, row.departmentLabel, row.primaryAi, row.currentWorker ?? ""]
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
