import type { LifePublicationCopy } from "../../../pipeline/life-publication-audit";
import { createHash } from "node:crypto";

/** Public fields reviewed together against one complete narration. */
export type LifeElderReviewCopy = Omit<LifePublicationCopy, "timestampLabels">;

/** Retain the original source digest when the approved release is retried. */
export interface LifeElderCopyEvidence {
  /** Digest computed from the narration submitted for audit. */
  storyDigest: string;
  /** Exact metadata accepted by that audit. */
  copy: LifeElderReviewCopy;
}

/** Current chapter version selected for approval or rendering. */
interface ElderReviewSource {
  /** Current chapter title, including any owner edits. */
  title: string;
  /** Complete narration selected for this release. */
  content: string;
  /** Evidence may be absent on older replacements. */
  evidence?: LifeElderCopyEvidence;
}

/** Only the title and narration audited for this copy can release it unchanged. */
export function currentElderReviewCopy(source: ElderReviewSource): LifeElderReviewCopy | undefined {
  const evidence = source.evidence;
  if (!evidence || source.title !== evidence.copy.title) {
    return undefined;
  }

  const digest = elderStoryDigest(source.content);

  return evidence.storyDigest === digest ? evidence.copy : undefined;
}

/** Preserve whitespace and part boundaries exactly as submitted to the fact-checker. */
export function elderStoryDigest(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}
