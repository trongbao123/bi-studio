import type { QcIssue } from "@/lib/crew/qc-types";
import type { RedrawFn } from "./revision";

/** Ảnh lại shot có lỗi `visualMatch` (Image Artist vẽ lại theo ghi chú lỗi) — không có `redraw` thì bỏ qua, chỉ vá EDL. */
export async function redrawVisualMatchIssues(byShot: Map<string, QcIssue[]>, redraw: RedrawFn | undefined, redrawn: Map<string, string>): Promise<void> {
  if (!redraw) return;
  for (const [shotId, issues] of byShot) {
    const visual = issues.find((issue) => issue.criterion === "visualMatch");
    if (!visual) continue;
    await redraw(shotId, visual.note);
    redrawn.set(shotId, `${redrawn.size}`);
  }
}
