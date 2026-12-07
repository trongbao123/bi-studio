import type { CrewJob } from "@/db/schema";
import { compactDirectorShotsSchema } from "@/../pipeline/crew/director-shots";
import { shotIdOf } from "./edl";
import type { QcIssueEvidence } from "./qc-provenance";
import type { QcIssue } from "./qc-types";

export type SceneMatrixSnapshot = {
  runUrl: string;
  directorJobId?: number;
  imageJobId?: number;
};

export type SceneMatrixScope = { videoId: number; runUrl: string | null; directorJobId?: number; imageJobId?: number };
export type SceneMatrixJob = Pick<CrewJob, "id" | "videoId" | "runUrl" | "role" | "status" | "output">;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function recordedJobId(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return value;
}

type SceneMatrixVideoRecord = { videoId: number; runUrl: string | null; progress: unknown };

/** Read attempt IDs only when the progress snapshot identifies the video's current workflow. */
export function sceneMatrixScope(video: SceneMatrixVideoRecord): SceneMatrixScope {
  const { videoId, runUrl, progress } = video;
  const snapshot = isRecord(progress) ? progress.sceneMatrix : null;
  if (!runUrl || !isRecord(snapshot) || snapshot.runUrl !== runUrl) return { videoId, runUrl };
  return { videoId, runUrl, directorJobId: recordedJobId(snapshot.directorJobId), imageJobId: recordedJobId(snapshot.imageJobId) };
}

type AttemptEvidence = { scope: SceneMatrixScope; job?: SceneMatrixJob | null };

function belongsToRun(scope: SceneMatrixScope, job: SceneMatrixJob) {
  return Boolean(scope.runUrl && job.runUrl === scope.runUrl && job.videoId === scope.videoId);
}

/** Use the persisted failed attempt and shot together; old aggregate errors yield no link. */
export function failedImageSceneLink({ scope, job, shotId }: AttemptEvidence & { shotId: string }): string | null {
  if (!job || !belongsToRun(scope, job) || scope.imageJobId !== job.id || job.role !== "image-artist" || job.status !== "failed") return null;
  const failure = isRecord(job.output) ? job.output.sceneImageFailure : null;
  if (!isRecord(failure) || failure.v !== 1 || failure.shotId !== shotId) return null;
  return `/studio/crew?role=image-artist&tab=execution&run=${job.id}`;
}

/** Expand only the completed Director run explicitly named by the current progress snapshot. */
export function historyMatrixRows({ scope, job }: AttemptEvidence): { shotId: string; script: boolean }[] {
  if (!job || !belongsToRun(scope, job) || scope.directorJobId !== job.id || job.role !== "director" || job.status !== "done") return [];
  const directorOutput = compactDirectorShotsSchema.safeParse(job.output);
  if (!directorOutput.success) return [];
  const { start, end, kind, text } = directorOutput.data;
  if (start.length !== end.length || start.length !== kind.length || start.length !== text.length) return [];
  if (start.some((time, index) => time < 0 || end[index] < time)) return [];
  return text.map((line, index) => ({ shotId: shotIdOf(index), script: Boolean(line.trim()) }));
}


/** Index the first saved QC issue for each explicitly named shot on the current export. */
export function qcIssuesByShot(assetId: number | undefined, qc: QcIssueEvidence | null): ReadonlyMap<string, QcIssue> {
  const issuesByShot = new Map<string, QcIssue>();
  if (assetId === undefined || qc?.sourceAssetId !== assetId || !Array.isArray(qc.issues)) return issuesByShot;

  for (const issue of qc.issues) {
    if (!Array.isArray(issue?.shotIds)) continue;
    for (const shotId of issue.shotIds) {
      if (typeof shotId === "string" && !issuesByShot.has(shotId)) issuesByShot.set(shotId, issue);
    }
  }
  return issuesByShot;
}

/** Một dòng lời đọc trên timeline thân video (giây). */
export type NarrationCue = { start: number; end: number; text: string };

/** Lời đọc phủ lên cảnh `[start, end)`: ghép các cue chồng lấn, theo thứ tự thời gian ("" khi cảnh không có lời). */
export function sceneNarration(cues: readonly NarrationCue[], start: number, end: number): string {
  return cues.filter((cue) => cue.start < end && cue.end > start).map((cue) => cue.text.trim()).filter(Boolean).join(" ");
}
