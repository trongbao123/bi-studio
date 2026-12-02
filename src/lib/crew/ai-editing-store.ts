import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appSettings, chapters, crewJobs, series, videos } from "@/db/schema";
import { withReservedTransaction } from "@/db/transaction";
import { assistantProposals, draftFingerprint, planAssistantDecision } from "./ai-editing";
import { draftSchema, edlDraftKey, edlSourceKey, manualSourceOf, type ManualSource } from "./edl-draft";
import { applyEdlOperations, type EdlEditOp } from "./edl-edit";
import type { QcIssue } from "./qc-types";

const fingerprintSchema = z.string().regex(/^[a-f0-9]{64}$/);
const decisionsSchema = z.object({
  sourceAssetId: z.number().int().positive(),
  decisions: z.record(fingerprintSchema, z.discriminatedUnion("outcome", [
    z.object({ outcome: z.literal("rejected") }),
    z.object({ outcome: z.literal("applied"), after: fingerprintSchema }),
  ])),
});

export const assistantRequestSchema = z.object({
  videoId: z.number().int().positive(),
  sourceAssetId: z.number().int().positive(),
  proposalId: fingerprintSchema,
  expectedDraft: fingerprintSchema,
  command: z.enum(["apply", "reject", "undo"]),
});

const decisionsKey = (videoId: number) => `edl_ai_proposals:${videoId}`;

function decisionsFor(stored: unknown, sourceAssetId: number): z.infer<typeof decisionsSchema> {
  const parsed = decisionsSchema.safeParse(stored);
  return parsed.success && parsed.data.sourceAssetId === sourceAssetId ? parsed.data : { sourceAssetId, decisions: {} };
}

type AssistantViewInput = {
  videoId: number;
  source: ManualSource;
  qc: { sourceAssetId?: number; issues: QcIssue[] } | null;
  ops: EdlEditOp[];
};

/** Load current proposal and decision state without returning private source media. */
export async function loadAssistantView({ videoId, source, qc, ops }: AssistantViewInput) {
  const proposals = assistantProposals({ source, qc, ops });
  const fingerprint = draftFingerprint(ops);
  if (!proposals.length) return { proposals: [], fingerprint };

  const [setting] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, decisionsKey(videoId)));
  const { decisions } = decisionsFor(setting?.value, source.assetId);
  return {
    fingerprint,
    proposals: proposals.map(({ id, issue, operation }) => ({
      id, issue, canApply: Boolean(source.bundle && operation),
      outcome: decisions[id]?.outcome,
      canUndo: decisions[id]?.outcome === "applied" && decisions[id].after === fingerprint,
    })),
  };
}

type AssistantRequest = z.infer<typeof assistantRequestSchema>;

/** Lock the same video row used by manual saves and persist the draft and decision together. */
export async function mutateAssistantProposal({ videoId, sourceAssetId, proposalId, expectedDraft, command }: AssistantRequest) {
  return withReservedTransaction(async (tx) => {
    const [video] = await tx.select({
      assets: videos.assets, status: videos.status, uploadStatus: videos.uploadStatus,
      youtubeVideoId: videos.youtubeVideoId, qc: videos.qc, channel: series.channel,
    }).from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId))
      .innerJoin(series, eq(series.id, chapters.seriesId)).where(eq(videos.id, videoId)).for("update", { of: videos });
    if (video?.assets["long.mp4"] !== sourceAssetId || video.status === "rendering" ||
      video.uploadStatus === "uploading" || video.status === "published" || video.youtubeVideoId) {
      return { error: "Bản xuất đã đổi, đang xử lý hoặc đã đăng. Hãy mở lại Xưởng xuất video." };
    }

    const sourceKey = edlSourceKey(videoId);
    const draftKey = edlDraftKey(videoId);
    const settingKey = decisionsKey(videoId);
    const rows = await tx.select({ key: appSettings.key, value: appSettings.value }).from(appSettings)
      .where(inArray(appSettings.key, [sourceKey, draftKey, settingKey]));
    const settings = new Map(rows.map(({ key, value }) => [key, value]));
    const source = manualSourceOf({ stored: settings.get(sourceKey), assetId: sourceAssetId, channel: video.channel });
    if (!source) return { error: "Không tìm thấy timeline của bản xuất." };

    if (command !== "reject") {
      const [pendingJob] = await tx.select({ id: crewJobs.id }).from(crewJobs).where(and(
        eq(crewJobs.videoId, videoId), eq(crewJobs.role, "film-editor"), eq(crewJobs.model, "người"),
        inArray(crewJobs.status, ["queued", "running"]),
      )).limit(1);
      if (pendingJob) return { error: "Video đang chờ dựng lại." };
    }
    if (command === "apply" && !source.bundle) return { error: "Bản xuất chưa có nguồn dựng lại." };

    const parsedDraft = draftSchema.safeParse(settings.get(draftKey));
    const ops = parsedDraft.success && parsedDraft.data.sourceAssetId === sourceAssetId ? parsedDraft.data.ops : [];
    if (draftFingerprint(ops) !== expectedDraft) return { error: "Nháp đã đổi. Hãy tải lại trước khi xử lý đề xuất." };

    const proposal = assistantProposals({ source, qc: video.qc, ops }).find(({ id }) => id === proposalId);
    if (!proposal) return { error: "Đề xuất không còn thuộc bản xuất hiện tại." };

    const state = decisionsFor(settings.get(settingKey), sourceAssetId);
    const plan = planAssistantDecision({ command, proposal, ops, decision: state.decisions[proposalId] });
    if ("error" in plan) return plan;

    if (plan.decision) state.decisions[proposalId] = plan.decision;
    else delete state.decisions[proposalId];
    if (command !== "reject") {
      applyEdlOperations({ ...source, ops: plan.ops });
      await writeSetting(tx, draftKey, { sourceAssetId, ops: plan.ops });
    }
    await writeSetting(tx, settingKey, state);
    return { ops: plan.ops };
  });
}

async function writeSetting(tx: ReturnType<typeof db>, key: string, value: unknown) {
  await tx.insert(appSettings).values({ key, value }).onConflictDoUpdate({
    target: appSettings.key, set: { value, updatedAt: new Date() },
  });
}
