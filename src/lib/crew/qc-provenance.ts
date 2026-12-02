import type { VideoQc } from "@/db/schema";

export type QcIssueEvidence = Pick<VideoQc, "sourceAssetId" | "issueTimebase" | "issues">;

type QcTiming = { kind: "export" } | { kind: "body"; exportBodyOffset: number };
type BindExportQcInput = { qc: VideoQc; assetId: number; timing: QcTiming };

/** Record QC on the exported player's clock using the offset of the intro that was actually joined. */
export function bindExportQc({ qc, assetId, timing }: BindExportQcInput): VideoQc {
  const offset = timing.kind === "body" ? timing.exportBodyOffset : 0;
  const issues = offset === 0
    ? qc.issues
    : qc.issues.map((issue) => ({ ...issue, at: issue.at + offset, until: issue.until + offset }));
  return { ...qc, issues, sourceAssetId: assetId, issueTimebase: "export" };
}
