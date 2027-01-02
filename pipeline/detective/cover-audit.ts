import type { RoutedTextProvider } from "@/lib/ai/types";
import { CoverAuditOutcome } from "@/lib/detective/CoverAuditOutcome.enum";
import { CoverRenderError, MAX_COVER_AUDIT_ATTEMPTS, coverFingerprint, shouldAudit, type AuditMark } from "./cover-audit-policy";
import { replaceCover, saveAuditMark, type PendingCover } from "./cover-audit-desk";
import { drawCover, loadEpisode } from "./cover-audit-files";
import { coverIssues, rewriteCover, type RewriteRequest } from "./episode-copy";
import { NoticeKind } from "./NoticeKind.enum";
import { announceOwner } from "./owner-notice";

/** Một tập cần soát và AI dùng để soát. */
export interface AuditRequest {
  /** Tập đang chờ duyệt. */
  pending: PendingCover;
  /** AI sinh chữ. */
  ai: RoutedTextProvider;
}

interface Audit extends AuditRequest {
  fingerprint: string;
}

/**
 * Soát bìa một tập; lệch thì viết lại riêng bìa, vẽ lại và thay ảnh.
 * @param request - tập chờ duyệt và AI
 * @returns kết quả của lượt soát; lỗi tạm thời trả `Failed` và không tính lượt
 */
export async function auditCover({ pending, ai }: AuditRequest): Promise<CoverAuditOutcome> {
  const { videoId, title, thumbnailId, mark } = pending;
  const fingerprint = coverFingerprint({ title, thumbnailId });
  if (!shouldAudit({ mark, fingerprint })) {
    return CoverAuditOutcome.Skipped;
  }

  try {
    return await inspect({ pending, ai, fingerprint });
  } catch (error) {
    const kind = error instanceof Error ? error.name : typeof error;
    console.warn(`Soát bìa video ${videoId} chưa xong (${kind}), để lượt sau thử lại.`);

    return CoverAuditOutcome.Failed;
  }
}

async function inspect(audit: Audit): Promise<CoverAuditOutcome> {
  const { videoId, title, script } = audit.pending;
  const episode = await loadEpisode({ videoId, script });
  if (episode === undefined) {
    return conclude({ audit, outcome: CoverAuditOutcome.InsufficientData });
  }

  const bia = currentCover(audit.pending) ?? episode.copy.bia;
  const request: RewriteRequest = {
    ai: audit.ai,
    script: episode.narration,
    headings: episode.headings,
    marks: episode.marks,
    cast: episode.cast,
    copy: { ...episode.copy, tieuDe: title, bia },
  };
  const { coverProblems, isTitleCriticized } = await coverIssues(request);

  if (coverProblems.length > 0) {
    return repair({ audit, request, isTitleCriticized });
  }

  if (!isTitleCriticized) {
    return conclude({ audit, outcome: CoverAuditOutcome.Passed });
  }

  const outcome = await conclude({ audit, outcome: CoverAuditOutcome.NeedsOwner });

  if (outcome === CoverAuditOutcome.Dropped) {
    return outcome;
  }

  await tellOwner({ audit, kind: NoticeKind.TitleNeedsOwner });

  return outcome;
}

function currentCover({ thumbnailId, mark }: PendingCover): AuditMark["cover"] {
  return mark?.thumbnailId === thumbnailId ? mark.cover : undefined;
}

interface Repair {
  audit: Audit;
  request: RewriteRequest;
  isTitleCriticized: boolean;
}

interface Failure {
  audit: Audit;
  isTitleCriticized: boolean;
  attempts?: number;
}

interface Conclusion {
  audit: Audit;
  outcome: CoverAuditOutcome;
  attempts?: number;
}

interface Announcement {
  audit: Audit;
  kind: NoticeKind;
}

async function repair({ audit, request, isTitleCriticized }: Repair): Promise<CoverAuditOutcome> {
  const { videoId, title, thumbnailId } = audit.pending;
  const rewritten = await rewriteCover(request);
  if (rewritten === undefined) {
    return giveUp({ audit, isTitleCriticized });
  }

  let assetId: number;
  try {
    const drawn = await drawCover({ videoId, bia: rewritten.bia });
    assetId = drawn.id;
  } catch (error) {
    if (!(error instanceof CoverRenderError)) {
      throw error;
    }

    return countRenderFailure({ audit, isTitleCriticized });
  }

  const mark: AuditMark = {
    fingerprint: coverFingerprint({ title, thumbnailId: assetId }),
    outcome: CoverAuditOutcome.Replaced,
    attempts: 0,
    thumbnailId: assetId,
    cover: rewritten.bia,
  };
  const isReplaced = await replaceCover({ videoId, thumbnailId, title, assetId, mark });
  if (!isReplaced) {
    return CoverAuditOutcome.Dropped;
  }

  await tellOwner({ audit, kind: NoticeKind.CoverChanged });
  if (isTitleCriticized) {
    await tellOwner({ audit, kind: NoticeKind.TitleNeedsOwner });
  }

  return CoverAuditOutcome.Replaced;
}

async function countRenderFailure({ audit, isTitleCriticized }: Failure): Promise<CoverAuditOutcome> {
  const { mark } = audit.pending;
  const earlier = mark?.fingerprint === audit.fingerprint ? mark.attempts : 0;
  const attempts = earlier + 1;

  if (attempts >= MAX_COVER_AUDIT_ATTEMPTS) {
    return giveUp({ audit, isTitleCriticized, attempts });
  }

  return conclude({ audit, outcome: CoverAuditOutcome.Failed, attempts });
}

async function giveUp({ audit, isTitleCriticized, attempts }: Failure): Promise<CoverAuditOutcome> {
  const outcome = await conclude({ audit, outcome: CoverAuditOutcome.NeedsOwner, attempts });

  if (outcome !== CoverAuditOutcome.Dropped) {
    await tellOwner({ audit, kind: NoticeKind.CoverNeedsOwner });
    if (isTitleCriticized) {
      await tellOwner({ audit, kind: NoticeKind.TitleNeedsOwner });
    }
  }

  return outcome;
}

async function conclude({ audit, outcome, attempts = 0 }: Conclusion): Promise<CoverAuditOutcome> {
  const { videoId, thumbnailId } = audit.pending;
  const concluded: AuditMark = {
    fingerprint: audit.fingerprint,
    outcome,
    attempts,
    thumbnailId,
    cover: currentCover(audit.pending),
  };
  const isSaved = await saveAuditMark({ videoId, mark: concluded });

  return isSaved ? outcome : CoverAuditOutcome.Dropped;
}

async function tellOwner({ audit, kind }: Announcement): Promise<void> {
  const { videoId, title } = audit.pending;
  await announceOwner({ kind, videoId, title });
}
