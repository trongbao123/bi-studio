import { videoQcFromRevision } from "./crew/revision";
import { bindExportQc } from "@/lib/crew/qc-provenance";
import { waitForStudioAi } from "@/lib/ai/studio-pause";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { withReservedTransaction } from "@/db/transaction";
import { crewJobs, videos, type VideoMeta } from "@/db/schema";
import { draftSchema, loadManualEditorVideo, saveManualSource, type ManualSource } from "@/lib/crew/edl-draft";
import { canReclaimManualEdit, confirmedTerminalManualRun, legacyManualRunUrl, MANUAL_EDIT_LEASE_MS, type ManualEditLease } from "@/lib/crew/manual-edit-lease";
import { loadSecrets } from "@/lib/secrets";
import { capOutput, runUrl } from "./crew";
import { qcDecisionStatus, qcKeptProblems } from "./crew/qc-outcome";
import { buildHistoryVideo } from "./history-script";
import { metadataHold, metadataHoldReasons } from "./life-meta-hold";
import { dedupeArtImages } from "./history-meta";
import { lifeMusicCredit } from "./render";
import { lifeMusicPlan } from "./life-score";
import { musicPlanFromEdl } from "./history-transitions";
import { duration } from "./ffmpeg";
import { snapshotHistoryInput } from "./manual-history-input";
import { snapshotLifeInput } from "./manual-life-input";
import { renderManualLife } from "./manual-life-render";
import { renderManualHistory } from "./manual-history-render";
import { autoPublishEligible } from "./youtube";
import { publishFromRelease } from "./publish";
import { OwnerReturnSourceUnavailableError, OwnerReturnUnresolvedError } from "./owner-return-edl";
import { ensureRelease, uploadAsset } from "./release";
import { buildManualStoryboard } from "./storyboard";

const RENDER_HEARTBEAT_MS = 360_000;

type ManualQueuedRender = { videoId: number; jobId: number };

async function claimManualRender({ videoId, jobId }: ManualQueuedRender) {
  const candidate = (await loadManualEditorVideo(videoId))?.legacy;
  const oldRun = candidate?.jobId === jobId && !candidate.obsolete ? await confirmedTerminalManualRun(candidate.runUrl) : null;
  return withReservedTransaction(async (tx) => {
    const [video] = await tx.select().from(videos).where(eq(videos.id, videoId)).for("update");
    const [job] = await tx.select().from(crewJobs)
      .where(and(eq(crewJobs.videoId, videoId), eq(crewJobs.id, jobId))).for("update");
    if (!video || job?.role !== "film-editor" || job.model !== "người") return null;
    const { status, assets, meta } = video;
    const now = Date.now();
    const previousLease = meta?.manualEditLease;
    const legacyOwner = !previousLease && oldRun && oldRun === legacyManualRunUrl({
      now, videoStatus: status, videoRunUrl: video.runUrl, jobRunUrl: job.runUrl,
      startedAt: job.startedAt, updatedAt: video.updatedAt,
    });
    const reclaim = job.status === "running" && (legacyOwner || canReclaimManualEdit({
      lease: previousLease, jobId, now, videoStatus: status, videoRunUrl: video.runUrl, jobRunUrl: job.runUrl,
    }));
    if (job.status !== "queued" && !reclaim) return null;
    if (!reclaim && (status === "rendering" || previousLease)) return null;
    const draft = draftSchema.parse(job.output);
    if (assets["long.mp4"] !== draft.sourceAssetId || video.meta?.historyFinishPending || video.uploadStatus === "uploading" || video.youtubeVideoId) {
      throw new Error("Bản nguồn đã đổi, đang dựng/đăng, hoặc đã có trên YouTube.");
    }
    const lease: ManualEditLease = {
      jobId, token: randomUUID().replaceAll("-", ""), expiresAt: now + MANUAL_EDIT_LEASE_MS,
      previousStatus: reclaim ? (previousLease?.previousStatus ?? qcDecisionStatus(video.qc?.decision ?? "held")) : status,
    };
    const run = runUrl() ?? null;
    await tx.update(videos).set({
      status: "rendering", runUrl: run, updatedAt: new Date(now),
      meta: sql`coalesce(${videos.meta}, '{}'::jsonb) || jsonb_build_object('manualEditLease', ${JSON.stringify(lease)}::jsonb)`,
    }).where(eq(videos.id, videoId));
    await tx.update(crewJobs).set({ status: "running", startedAt: new Date(now), runUrl: run }).where(eq(crewJobs.id, jobId));
    return { assets, meta, lease, draft, sourceAssetId: draft.sourceAssetId };
  });
}

function ownsManualLease(videoId: number, token: string) {
  return and(eq(videos.id, videoId), eq(videos.status, "rendering"), sql`${videos.meta}->'manualEditLease'->>'token' = ${token}`);
}

async function failQueuedManualJob({ videoId, jobId }: ManualQueuedRender, error: unknown) {
  const summary = error instanceof Error ? error.message : String(error);
  await db().update(crewJobs).set({ status: "failed", finishedAt: new Date(), summary: summary.slice(0, 300) })
    .where(and(eq(crewJobs.id, jobId), eq(crewJobs.videoId, videoId), eq(crewJobs.status, "queued")));
}

type RenderSourceClaim = Pick<NonNullable<Awaited<ReturnType<typeof claimManualRender>>>, "meta" | "sourceAssetId">;
type PersistManualRenderInput = {
  videoId: number;
  jobId?: number;
  exportName: string;
  saved: RenderSourceClaim;
  source: ManualSource;
  owner?: string;
  manualLease?: string;
  returnLease?: string;
  rendered: Awaited<ReturnType<typeof renderManualHistory> | ReturnType<typeof renderManualLife>>;
};

async function persistManualRender({ videoId, jobId, exportName, saved, source, owner, returnLease, manualLease, rendered }: PersistManualRenderInput) {
  const releaseId = await ensureRelease(videoId, false);
  if (!releaseId) throw new Error("Không mở được release của video.");
  const seconds = await duration(rendered.revision.file);
  const assetId = await uploadAsset(videoId, releaseId, rendered.revision.file, exportName);
  if (!assetId) throw new Error("Không cất được bản xuất chỉnh tay.");
  const newSource = { ...source, assetId, edl: rendered.edl, bundle: undefined };
  const archive = rendered.kind === "lich-su"
    ? snapshotHistoryInput({
      videoId, releaseId, source: newSource, shots: rendered.shots, places: rendered.places,
      baseline: rendered.baseline, sceneFiles: rendered.sceneFiles, narration: rendered.narration, manualEffects: rendered.manualEffects, renderer: rendered.renderer, art: rendered.art, motion: rendered.motion,
    })
    : snapshotLifeInput({ ...rendered.snapshot, videoId, releaseId, source: newSource });
  const bundle = await archive.catch((error: unknown) => {
    console.warn("Không lưu được clip nguồn cho lượt chỉnh tiếp:", error);
    return undefined;
  });
  const { revision } = rendered;
  const metadataIssues = saved.meta?.metadataIssues;
  const keptProblems = qcKeptProblems(revision);
  const gate = metadataHold({ decision: revision.decision, issues: metadataIssues, problems: keptProblems });
  const { problems } = gate;
  const status = qcDecisionStatus(gate.decision);
  const finishHistory = rendered.kind === "lich-su" && status !== "held";
  const qc = videoQcFromRevision(revision);
  const historyCredits: VideoMeta["historyCredits"] = rendered.kind === "lich-su" ? {
    images: dedupeArtImages([
      ...(saved.meta?.historyCredits?.images ?? []).map((image) => ({ ...image, file: "" })), ...rendered.images,
    ]).map(({ title, url, license, artist, synthetic }) => ({ title, url, license, artist, synthetic })),
    musicFiles: [...new Set(musicPlanFromEdl(rendered.edl, source.seconds, rendered.aiTracksByMood).map(({ file }) => file))],
  } : undefined;
  const tracks = rendered.kind === "chuyen-doi" && rendered.snapshot.manifest.manualMusic
    ? [...new Set(lifeMusicPlan(rendered.edl.music, source.seconds, rendered.aiTracksByMood).map(({ file }) => file))]
    : [];
  const lifeCredit = lifeMusicCredit(tracks);
  const description = saved.meta?.description;
  let creditMeta: Partial<VideoMeta> | undefined;
  if (historyCredits) creditMeta = { historyCredits, historyFinishPending: finishHistory };
  else if (lifeCredit && description && !description.includes(lifeCredit)) creditMeta = { description: `${description}\n\n${lifeCredit}` };
  const owned = manualLease ? ownsManualLease(videoId, manualLease) : and(
    eq(videos.id, videoId), eq(videos.status, "rendering"),
    sql`${videos.meta}->'qcReturn'->>'lease' = ${returnLease}`,
    owner ? eq(videos.runUrl, owner) : undefined,
  );
  const leaseKey = manualLease ? "manualEditLease" : "qcReturn";
  await withReservedTransaction(async (tx) => {
    const [kept] = await tx.update(videos).set({
      status: finishHistory ? "rendering" : status, qc: bindExportQc({ qc, assetId, timing: { kind: "export" } }), durationSec: Math.round(seconds),
      uploadStatus: "none", uploadError: null,
      meta: sql`(coalesce(${videos.meta}, '{}'::jsonb) - ${leaseKey}::text) || ${JSON.stringify(creditMeta ?? {})}::jsonb`,
      assets: sql`${videos.assets} || jsonb_build_object('long.mp4', ${assetId}::bigint)`,
      error: problems.length ? problems.join("\n").slice(0, 2000) : null, updatedAt: new Date(),
    }).where(and(
      owned,
      sql`${videos.assets}->>'long.mp4' = ${String(saved.sourceAssetId)}`,
    )).returning({ id: videos.id });
    if (!kept) throw new Error("Lượt dựng đã mất quyền ghi bản xuất.");
    if (jobId !== undefined) await tx.update(crewJobs).set({
      status: "done", finishedAt: new Date(), summary: `Bản chỉnh tay: dựng lại ${rendered.changedCount} cảnh`,
      output: capOutput(rendered.edl),
    }).where(eq(crewJobs.id, jobId));
  });
  await saveManualSource(videoId, { ...newSource, bundle }).catch((error: unknown) => console.warn(error));
  const shotBounds = newSource.shots.map(({ start, end }) => ({ start, end }));
  await buildManualStoryboard({ isLifeStory: historyCredits === undefined, videoId, releaseId, videoFile: rendered.revision.file, sourceAssetId: assetId, cues: newSource.cues, bounds: shotBounds });
  if (finishHistory) {
    await buildHistoryVideo(videoId, Boolean(returnLease)).catch((error: unknown) => {
      console.warn("Bản dựng đã lưu, bước ghi công sẽ thử lại:", error);
    });
  } else if (returnLease && status === "ready" && await autoPublishEligible(videoId)) {
    const [upload] = await db().update(videos)
      .set({ uploadStatus: "uploading", updatedAt: new Date() })
      .where(and(eq(videos.id, videoId), eq(videos.status, "ready"), eq(videos.uploadStatus, "none"), isNull(videos.youtubeVideoId),
        sql`${videos.assets}->>'long.mp4' = ${String(assetId)}`))
      .returning({ id: videos.id });
    if (upload) await publishFromRelease(videoId);
  }
}

/** Dựng bản chỉnh tay của đúng job đã lưu, giữ nguyên bản xuất nếu xử lý hỏng trước khi đẩy lên kho. */
export async function runManualEdlRender({ videoId, jobId }: ManualQueuedRender): Promise<void> {
  if (!Number.isSafeInteger(videoId) || !Number.isSafeInteger(jobId) || videoId < 1 || jobId < 1) {
    throw new Error("Lệnh dựng tay cần mã video và mã lượt hợp lệ.");
  }
  await loadSecrets(true);
  // Daily does not dispatch manual edits. Preserve this invocation without acquiring a lease.
  await waitForStudioAi();
  const saved = await claimManualRender({ videoId, jobId }).catch(async (error: unknown) => {
    await failQueuedManualJob({ videoId, jobId }, error);
    throw error;
  });
  if (!saved) return;
  let dir: string | undefined;
  const owned = ownsManualLease(videoId, saved.lease.token);
  const heartbeat = setInterval(() => {
    const expiresAt = Date.now() + MANUAL_EDIT_LEASE_MS;
    db().update(videos).set({
      updatedAt: new Date(),
      meta: sql`jsonb_set(${videos.meta}, '{manualEditLease,expiresAt}', to_jsonb(${expiresAt}::bigint))`,
    }).where(owned).catch((error: unknown) => console.warn("Không cập nhật được tiến trình dựng tay:", error));
  }, RENDER_HEARTBEAT_MS).unref();
  try {
    dir = await mkdtemp(path.join(tmpdir(), "manual-edit-"));
    const editor = await loadManualEditorVideo(videoId);
    const source = editor?.source;
    if (!editor || !source?.bundle || source.assetId !== saved.sourceAssetId) {
      throw new Error("Không còn clip nguồn đúng với bản đã chỉnh.");
    }
    const request = { videoId, title: editor.title, dir, source, ops: saved.draft.ops, currentAssets: saved.assets };
    const rendered = source.channel === "lich-su" ? await renderManualHistory(request) : await renderManualLife(request);
    await persistManualRender({ videoId, jobId, exportName: `edit-export-${jobId}-${saved.lease.token}.mp4`, saved, source, manualLease: saved.lease.token, rendered });
  } catch (error) {
    const summary = error instanceof Error ? error.message : String(error);
    await withReservedTransaction(async (tx) => {
      const [released] = await tx.update(videos).set({
        status: saved.lease.previousStatus, meta: sql`${videos.meta} - 'manualEditLease'`, updatedAt: new Date(),
      }).where(and(owned, sql`${videos.assets}->>'long.mp4' = ${String(saved.sourceAssetId)}`)).returning({ id: videos.id });
      if (released) await tx.update(crewJobs).set({ status: "failed", finishedAt: new Date(), summary: summary.slice(0, 300) })
        .where(eq(crewJobs.id, jobId));
    });
    throw error;
  } finally {
    clearInterval(heartbeat);
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}

type OwnerReturnClaim = { videoId: number; sourceAssetId: number; lease: string; owner?: string };

async function claimOwnerReturn({ videoId, sourceAssetId, lease, owner }: OwnerReturnClaim) {
  return withReservedTransaction(async (tx) => {
    const [video] = await tx.select().from(videos).where(eq(videos.id, videoId)).for("update");
    const request = video?.meta?.qcReturn;
    if (!video || !request?.note || video.status !== "queued" || video.uploadStatus === "uploading" || video.youtubeVideoId) return null;
    if (video.assets["long.mp4"] !== sourceAssetId || (request.sourceAssetId && request.sourceAssetId !== sourceAssetId)) return null;

    const meta: VideoMeta = { ...video.meta!, qcReturn: { ...request, lease } };
    await tx.update(videos).set({ meta, status: "rendering", runUrl: owner, updatedAt: new Date() }).where(eq(videos.id, videoId));
    return { meta, sourceAssetId, note: request.note };
  });
}

/** Resume only when the archived inputs belong to the selected export; false permits the legacy full render. */
export async function runOwnerReturn(videoId: number, expectedSourceAssetId?: number): Promise<boolean> {
  const editor = await loadManualEditorVideo(videoId);
  if (expectedSourceAssetId !== undefined && editor?.assetId !== expectedSourceAssetId) {
    await db().update(videos)
      .set({ status: "held", error: "Bản xuất đã đổi sau khi chủ kênh trả lại.", updatedAt: new Date() })
      .where(and(eq(videos.id, videoId), eq(videos.status, "queued"),
        sql`${videos.meta}->'qcReturn'->>'sourceAssetId' = ${String(expectedSourceAssetId)}`,
        sql`${videos.assets}->>'long.mp4' is distinct from ${String(expectedSourceAssetId)}`));
    return true;
  }
  const source = editor?.source;
  if (!editor || !source?.bundle || !source.bundle.parts.every(({ name, id }) => editor.assets[name] === id)) return false;

  const lease = randomUUID();
  const owner = runUrl();
  const saved = await claimOwnerReturn({ videoId, sourceAssetId: source.assetId, lease, owner });
  if (!saved) return true;
  const owned = and(eq(videos.id, videoId), eq(videos.status, "rendering"),
    sql`${videos.assets}->>'long.mp4' = ${String(saved.sourceAssetId)}`,
    sql`${videos.meta}->'qcReturn'->>'lease' = ${lease}`);
  const heartbeat = setInterval(() => {
    db().update(videos).set({ updatedAt: new Date() }).where(owned)
      .catch((error: unknown) => console.warn("Không cập nhật được tiến trình trả về:", error));
  }, RENDER_HEARTBEAT_MS).unref();

  let dir: string | undefined;
  try {
    dir = await mkdtemp(path.join(tmpdir(), "owner-return-"));
    const request = { videoId, title: editor.title, dir, source, ops: [], currentAssets: editor.assets, ownerNote: saved.note };
    const rendered = source.channel === "lich-su" ? await renderManualHistory(request) : await renderManualLife(request);
    await persistManualRender({ videoId, exportName: `owner-revision-${lease}.mp4`, saved, source, owner, returnLease: lease, rendered });
    return true;
  } catch (error) {
    const unavailable = error instanceof OwnerReturnSourceUnavailableError;
    const status = error instanceof OwnerReturnUnresolvedError ? "held" : "queued";
    const failure = error instanceof Error ? error.message.slice(0, 1000) : String(error).slice(0, 1000);
    const reasons = metadataHoldReasons(saved.meta.metadataIssues);
    const reason = [...reasons, failure].join("\n");
    const [released] = await db().update(videos).set({
      status,
      meta: sql`${videos.meta} #- '{qcReturn,lease}'`,
      error: reason,
      updatedAt: new Date(),
    }).where(owned).returning({ id: videos.id });
    if (unavailable) return !released;
    if (status === "held") return true;
    throw error;
  } finally {
    clearInterval(heartbeat);
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}
