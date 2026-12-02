import { createHash } from "node:crypto";
import { CHANNEL_STYLE } from "./channel-style";
import type { ManualSource } from "./edl-draft";
import { edlEditOpSchema, type EdlEditOp } from "./edl-edit";
import type { QcIssueEvidence } from "./qc-provenance";
import type { QcIssue } from "./qc-types";

export type AssistantCommand = "apply" | "reject" | "undo";
export type AssistantDecision = { outcome: "rejected" } | { outcome: "applied"; after: string };
export type AssistantProposal = { id: string; issue: QcIssue; operation: EdlEditOp | null };

type ProposalInput = {
  source: ManualSource;
  qc: QcIssueEvidence | null;
  ops: readonly EdlEditOp[];
};

function fingerprint(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

/** Hash normalized operations so PostgreSQL JSON key order cannot change the revision. */
export function draftFingerprint(ops: readonly EdlEditOp[]): string {
  return fingerprint(ops.map((op) => edlEditOpSchema.parse(op)));
}

type GradeEvidence = Pick<ProposalInput, "source" | "ops"> & { issue: QcIssue };

function gradeFromQc({ issue, source, ops }: GradeEvidence): EdlEditOp | null {
  if (issue.criterion !== "visualMatch") return null;
  const requestedGrade = /^grade:\s*(\w+)[.!]?$/iu.exec(issue.suggestion.trim())?.[1]?.toLowerCase();
  const grade = CHANNEL_STYLE[source.channel].grades.find((candidate) => candidate === requestedGrade);
  const start = issue.at - source.bodyOffset;
  const end = issue.until - source.bodyOffset;
  if (!grade || start < 0 || end > source.seconds || start >= end) return null;

  const shots = source.shots.filter((shot) => shot.start < end && shot.end > start);
  if (shots.length !== 1 || shots[0].start > start || shots[0].end < end) return null;
  const shotId = shots[0].id;
  if (issue.shotIds?.length && (issue.shotIds.length !== 1 || issue.shotIds[0] !== shotId)) return null;
  if (source.edl.shots.find((shot) => shot.shotId === shotId)?.grade === grade) return null;
  // Changing a shot's image or grade invalidates the original QC observation for that shot.
  if (ops.some((op) => (op.type === "setGrade" || op.type === "replaceImage") && op.shotId === shotId)) return null;

  return { type: "setGrade", shotId, grade };
}

/** Use only QC written for this export and keep unsupported changes advisory. */
export function assistantProposals({ source, qc, ops }: ProposalInput): AssistantProposal[] {
  if (qc?.sourceAssetId !== source.assetId || qc.issueTimebase !== "export" || !Array.isArray(qc.issues)) return [];

  return qc.issues.flatMap((issue, index) => {
    if (!issue || !Number.isFinite(issue.at) || !Number.isFinite(issue.until) ||
      issue.at < 0 || issue.until < issue.at || issue.at >= source.bodyOffset + source.seconds ||
      typeof issue.note !== "string" || typeof issue.suggestion !== "string") return [];
    const id = fingerprint([source.assetId, index, issue.at, issue.until, issue.criterion,
      issue.severity, issue.note, issue.suggestion, issue.shotIds]);
    return [{ id, issue, operation: gradeFromQc({ issue, source, ops }) }];
  });
}

type DecisionInput = {
  command: AssistantCommand;
  proposal: AssistantProposal;
  ops: EdlEditOp[];
  decision: AssistantDecision | undefined;
};

type DecisionResult = { ops: EdlEditOp[]; decision: AssistantDecision | undefined } | { error: string };

export const MAX_DRAFT_OPERATIONS = 200;

/** Preserve newer draft edits by undoing only the exact revision produced by Apply. */
export function planAssistantDecision({ command, proposal, ops, decision }: DecisionInput): DecisionResult {
  if (command === "undo") {
    if (decision?.outcome !== "applied" || decision.after !== draftFingerprint(ops) || !ops.length) {
      return { error: "Nháp đã đổi. Không thể hoàn tác riêng đề xuất này." };
    }
    return { ops: ops.slice(0, -1), decision: undefined };
  }
  if (decision) return { error: "Đề xuất đã được xử lý." };
  if (command === "reject") return { ops, decision: { outcome: "rejected" } };
  if (!proposal.operation || ops.length >= MAX_DRAFT_OPERATIONS) {
    return { error: "Đề xuất này chưa có thao tác phù hợp với nháp hiện tại." };
  }

  const editedOps = [...ops, proposal.operation];
  return { ops: editedOps, decision: { outcome: "applied", after: draftFingerprint(editedOps) } };
}
