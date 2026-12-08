import { z } from "zod";
import { textProvider } from "@/lib/ai";
import type { Route } from "@/lib/ai/routing";
import type { DirectorShot, Edl } from "@/lib/crew/edl";
import type { QcIssue } from "@/lib/crew/qc-types";

type RetentionRisk = { shotId: string; reason: string };
type RetentionInput = { edl: Edl; script: string; lessons: string; routes: Route[] };
type RetentionIssuesInput = { shots: readonly DirectorShot[]; risks: readonly RetentionRisk[] };

const MAX_RISKS = 8;
const MAX_RISK_REASON_CHARS = 400;
const risksSchema = z.object({
  risks: z.array(z.object({ shotId: z.string().min(1), reason: z.string().trim().min(1).max(MAX_RISK_REASON_CHARS) })).max(MAX_RISKS),
});

/** Predict where the current script and EDL may lose viewers, without writing edits. */
export async function runRetentionEditor({ edl, script, lessons, routes }: RetentionInput): Promise<{ risks: RetentionRisk[] }> {
  if (!edl.shots.length || !routes.length || !script.trim()) return { risks: [] };
  return textProvider().generateJson({
    system: `Dự báo tối đa ${MAX_RISKS} điểm rơi giữ chân có căn cứ. Chỉ dùng shotId trong EDL. Mỗi lý do nêu điểm yếu và gợi ý chỉnh nhịp, không đổi nội dung kể.`,
    prompt: `${lessons}\n\nKỊCH BẢN\n${script}\n\nEDL\n${JSON.stringify(edl)}`,
    schema: risksSchema,
    routes,
    role: "retention",
    tier: "quality",
  });
}

/** Resolve a risk to the current director's shot and timing, discarding stale or duplicate IDs. */
export function retentionIssues({ shots, risks }: RetentionIssuesInput): QcIssue[] {
  const shotById = new Map(shots.map((shot) => [shot.id, shot]));
  const issues: QcIssue[] = [];
  for (const { shotId, reason } of risks) {
    const shot = shotById.get(shotId);
    if (!shot || !reason.trim()) continue;
    shotById.delete(shotId);
    issues.push({
      at: shot.start,
      until: shot.end,
      shotIds: [shotId],
      criterion: "pacing",
      severity: "minor",
      note: reason,
      suggestion: reason,
    });
  }
  return issues;
}
