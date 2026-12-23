import { createHash } from "node:crypto";
import { renderBlockingIssues } from "@/lib/story/held-chapter";
import { LIFE_GENRE } from "@/lib/story/life";
import { currentElderReviewCopy } from "@/lib/story/life-elder-review-copy";
import { LifeElderRewriteState } from "@/lib/story/enums/LifeElderRewriteState.enum";
import type { WebTextCandidate, WebTextRecord } from "./web-text.types";

/** Dạng viết dấu truyện; phải khớp `md5()` của Postgres. */
const DIGEST_ENCODING = "hex";

/** Phần nguồn quyết định metadata; lượt dựng đưa `content`, hàng việc đưa `contentDigest` tính ở DB. */
type StorySource = Pick<WebTextCandidate, "content" | "chapterTitle" | "elderProfile" | "meta"> & Partial<Pick<WebTextCandidate, "contentDigest">>;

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
  const digest = source.contentDigest ?? createHash("md5").update(source.content).digest(DIGEST_ENCODING);
  const parts = JSON.stringify([digest, source.chapterTitle, elder, reviewed]);

  return createHash("sha256").update(parts).digest(DIGEST_ENCODING);
}

/**
 * Video đời xếp hàng mà lượt dựng tới có thể làm metadata trên browser.
 * @param candidate - video
 * @returns false cho kênh khác, video đã đăng, đang viết lại, bị chặn hoặc chưa có truyện
 */
function isEligible(candidate: WebTextCandidate): boolean {
  const { meta } = candidate;
  const isLifeChapter = candidate.genre === LIFE_GENRE && candidate.episodeChapters === 0;
  const isBusyElsewhere = Boolean(candidate.youtubeVideoId) || Boolean(meta?.slimRewriting) || Boolean(meta?.qcReturn);
  const isOtherRender = Boolean(meta?.compilation) || Boolean(meta?.manualEditLease);
  const isOccupied = isBusyElsewhere || isOtherRender;
  const isOutOfScope = !isLifeChapter || !candidate.hasStory;

  return !isOccupied && !isOutOfScope;
}

/**
 * Chương thiếu bằng chứng người kể thì lượt dựng sẽ giữ lại, làm chữ trên browser là phí lượt.
 * @param candidate - video
 * @param content - lời kể
 * @returns true nếu lượt dựng sẽ chặn
 */
export function isRenderBlocked(candidate: WebTextCandidate, content: string): boolean {
  const source = { id: candidate.chapterId, content, elderProfile: candidate.elderProfile, updatedAt: candidate.chapterUpdatedAt };
  const blocking = renderBlockingIssues(source, candidate.videoId, candidate.meta?.editorialApproval);

  return blocking.length > 0;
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

/** Số ký tự dấu truyện đưa vào tên ô cache. */
const CACHE_HASH_CHARS = 8;

/** Phần quyết định tên ô cache tiêu đề của một lượt dựng. */
interface RenderCacheSource {
  /** Dấu prompt metadata, không chứa tên chương. */
  publicationTag: string;
  /** Dấu truyện, có tên chương. */
  storyHash: string;
  /** Metadata lấy từ browser. */
  isWebMeta: boolean;
}

/**
 * Metadata web đổi theo tên chương còn `publicationTag` thì không, nên ô cache phải tách theo dấu truyện
 * để tiêu đề cũ không ghép với chữ ảnh bìa mới.
 * @param source - dấu prompt, dấu truyện và nguồn metadata
 * @returns đuôi tên ô cache
 */
export function renderCacheTag({ publicationTag, storyHash, isWebMeta }: RenderCacheSource): string {
  if (!isWebMeta) {
    return publicationTag;
  }

  const storyTag = storyHash.slice(0, CACHE_HASH_CHARS);

  return `${publicationTag}-${storyTag}`;
}
