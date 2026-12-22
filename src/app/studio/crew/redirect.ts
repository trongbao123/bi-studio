import { isCrewRoleId } from "@/lib/crew/roster";
import { parseStudioTaskId } from "@/lib/studio/task-state";

/** Lưới Đội AI — đích mặc định của link cũ `/studio/crew`. */
export const TEAM_GRID_PATH = "/studio/ai/team";

/**
 * Link cũ của `/studio/crew` đi đâu: `?role=` hợp lệ → hồ sơ vai; `?video=` → trang video; `?view=flow` → danh sách video;
 * còn lại → lưới Đội AI.
 * @param params - query string của link cũ
 * @returns đường dẫn đích
 */
export function crewRedirectTarget(params: Record<string, string | string[] | undefined>): string {
  if (typeof params.role === "string" && isCrewRoleId(params.role)) return `${TEAM_GRID_PATH}/${params.role}`;

  const video = parseStudioTaskId(params.video);
  if (video !== undefined) return `/videos/${video}`;

  return params.view === "flow" ? "/videos" : TEAM_GRID_PATH;
}
