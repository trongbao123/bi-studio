import { z } from "zod";
import { CrewPromptKey } from "@/lib/prompts/enums/CrewPromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import { textProvider } from "@/lib/ai";
import type { DirectorShot, Edl } from "@/lib/crew/edl";
import type { QcIssue } from "@/lib/crew/qc-types";

type RetentionRisk = { shotId: string; reason: string };
type RetentionInput = { edl: Edl; script: string; lessons: string };
type RetentionIssuesInput = { shots: readonly DirectorShot[]; risks: readonly RetentionRisk[] };

const MAX_RISKS = 8;
const MAX_RISK_REASON_CHARS = 400;
const risksSchema = z.object({
  risks: z.array(z.object({ shotId: z.string().min(1), reason: z.string().trim().min(1).max(MAX_RISK_REASON_CHARS) })).max(MAX_RISKS),
});

/** Predict where the current script and EDL may lose viewers, without writing edits. */
export async function runRetentionEditor({ edl, script, lessons }: RetentionInput): Promise<{ risks: RetentionRisk[] }> {
  if (!edl.shots.length || !script.trim()) return { risks: [] };

  const system = promptText(CrewPromptKey.RetentionSystem, { max_risks: String(MAX_RISKS) });
  const prompt = promptText(CrewPromptKey.RetentionPrompt, { lessons, script, edl: JSON.stringify(edl) });

  return textProvider().generateJson({
    system,
    prompt,
    schema: risksSchema,
    job: "retention",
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
