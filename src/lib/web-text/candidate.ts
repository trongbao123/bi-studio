import { createHash } from "node:crypto";
import { renderBlockingIssues } from "@/lib/story/held-chapter";
import { LIFE_GENRE } from "@/lib/story/life";
import { currentElderReviewCopy } from "@/lib/story/life-elder-review-copy";
import { LifeElderRewriteState } from "@/lib/story/enums/LifeElderRewriteState.enum";
import type { WebTextCandidate, WebTextRecord } from "./web-text.types";

/** Phần nguồn quyết định metadata. */
type StorySource = Pick<WebTextCandidate, "content" | "chapterTitle" | "elderProfile" | "meta">;

/**
 * @param source - truyện và bản đã duyệt
 * @returns bản chủ kênh đã duyệt còn khớp truyện, nếu có
 */
export function reviewedCopyOf({ content, chapterTitle, meta }: StorySource) {
  const isApproved = meta?.elderRewriteState === LifeElderRewriteState.Approved;
  const evidence = isApproved ? meta?.elderReviewCopy : undefined;

  return currentElderReviewCopy({ title: chapterTitle, content, evidence });
}

/**
 * @param source - truyện
 * @returns dấu nội dung; đổi thì câu trả lời cũ không còn dùng được
 */
export function storyHashOf(source: StorySource): string {
  const reviewed = reviewedCopyOf(source) ?? null;
  const elder = source.elderProfile ?? null;
  const parts = JSON.stringify([source.content, source.chapterTitle, elder, reviewed]);

  return createHash("sha256").update(parts).digest("hex");
}

/**
 * Video đời xếp hàng mà lượt dựng tới có thể làm metadata trên browser.
 * @param candidate - video
 * @returns false cho kênh khác, video đã đăng, đang viết lại, bị chặn hoặc chưa có truyện
 */
function isEligible(candidate: WebTextCandidate): boolean {
  const { meta, videoId } = candidate;
  const isLifeChapter = candidate.genre === LIFE_GENRE && candidate.episodeChapters === 0;
  const isBusyElsewhere = Boolean(candidate.youtubeVideoId) || Boolean(meta?.slimRewriting) || Boolean(meta?.qcReturn);
  const isOtherRender = Boolean(meta?.compilation) || Boolean(meta?.manualEditLease);
  const hasStory = candidate.content.trim().length > 0;
  const isOccupied = isBusyElsewhere || isOtherRender;
  const isOutOfScope = !isLifeChapter || !hasStory;
  if (isOccupied || isOutOfScope) {
    return false;
  }

  const source = { id: candidate.chapterId, content: candidate.content, elderProfile: candidate.elderProfile, updatedAt: candidate.chapterUpdatedAt };
  const blocking = renderBlockingIssues(source, videoId, meta?.editorialApproval);

  return blocking.length === 0;
}

/**
 * Video đã có metadata từ lượt dựng trước thì để nguyên, trừ khi bản giữ đã xuất xong và được xếp hàng lại.
 * @param candidate - video chưa có bản ghi việc
 * @returns true nếu cần làm mới
 */
function lacksMetadata({ meta, durationSec }: WebTextCandidate): boolean {
  if (!meta?.lifeMetadataVersion) {
    return true;
  }

  const isExportedHeld = Boolean(meta.metadataIssues?.length) && durationSec !== null;

  return isExportedHeld;
}

/**
 * @param candidate - video đang xếp hàng
 * @param record - bản ghi việc đã có
 * @returns true nếu việc metadata của video do hàng này quản
 */
export function needsWebMetadata(candidate: WebTextCandidate, record: WebTextRecord | null): boolean {
  if (!isEligible(candidate)) {
    return false;
  }

  return Boolean(record) || lacksMetadata(candidate);
}
