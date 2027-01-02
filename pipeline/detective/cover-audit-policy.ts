import { createHash } from "node:crypto";
import { CoverAuditOutcome } from "@/lib/detective/CoverAuditOutcome.enum";
import { DetectivePromptKey } from "@/lib/prompts/enums/DetectivePromptKey.enum";
import { promptSource } from "@/lib/prompts/store";
import type { VideoMeta } from "@/db/schema";

/** Phiên bản luật soát bìa; tăng lên thì mọi tập được soát lại. */
export const COVER_AUDIT_RULE_VERSION = 1;

/** Số lần vẽ hỏng tối đa trước khi giao cho chủ kênh. */
export const MAX_COVER_AUDIT_ATTEMPTS = 3;

/** Dấu soát bìa lưu trong `meta.coverAudit`. */
export type AuditMark = NonNullable<VideoMeta["coverAudit"]>;

/** Lỗi khi vẽ bìa; chỉ loại này mới tính vào số lần thử. */
export class CoverRenderError extends Error {
  override name = "CoverRenderError";
}

/**
 * Vân tay của một lần soát: đổi luật, lời nhắc, tiêu đề hay ảnh bìa thì đổi.
 * @param input - tiêu đề đang hiện và mã asset ảnh bìa
 * @returns chuỗi sha256
 */
export function coverFingerprint({ title, thumbnailId }: { title: string; thumbnailId: number | null }): string {
  const parts = [COVER_AUDIT_RULE_VERSION, promptSource(DetectivePromptKey.Copy), promptSource(DetectivePromptKey.CoverReview), title, thumbnailId];

  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

/**
 * Tập này có cần soát ở lượt hiện tại không.
 * @param input - dấu soát cũ và vân tay hiện tại
 * @returns `true` khi chưa soát, đầu vào đã đổi, hoặc lần vẽ trước hỏng còn lượt thử
 */
export function shouldAudit({ mark, fingerprint }: { mark: AuditMark | undefined; fingerprint: string }): boolean {
  if (mark?.fingerprint !== fingerprint) {
    return true;
  }

  const isRetryable = mark.outcome === CoverAuditOutcome.Failed && mark.attempts < MAX_COVER_AUDIT_ATTEMPTS;

  return isRetryable;
}
