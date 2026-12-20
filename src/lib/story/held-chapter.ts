import { createHash } from "node:crypto";
import type { Chapter } from "@/db/schema";
import { LifeElderIssue } from "./enums/LifeElderIssue.enum";
import { LIFE_ELDER_ISSUE_MESSAGES, LIFE_FEMALE_FIRST_PERSON_MESSAGE } from "./constants/life-elder.constant";
import { hasFemaleFirstPersonNarration, lifeElderIssueCodes } from "./life-elder";

/** Fields used to verify editorial consent. */
type RenderSource = Pick<Chapter, "id" | "content" | "elderProfile" | "updatedAt">;

/** Bind owner consent to the persisted chapter revision and video.
 * @param source - Original chapter
 * @param videoId - Target video
 * @returns Version digest
 */
export function heldChapterVersion(source: RenderSource, videoId: number): string {
  return createHash("sha256").update(JSON.stringify([
    videoId, source.id, source.updatedAt, source.content, source.elderProfile,
  ])).digest("hex");
}

/**
 * Chương xưng "tôi" là nhân vật nữ không thể giao cho người dẫn chuyện nam; chủ kênh xác nhận cảnh báo cũng không mở được.
 * @param source - chương hiện tại
 * @returns thông báo chặn, rỗng khi người dẫn chuyện nam đọc được chương
 */
function narratorMismatchMessages(source: RenderSource): string[] {
  const mismatch = hasFemaleFirstPersonNarration({ content: source.content, profile: source.elderProfile });
  if (mismatch) {
    return [LIFE_FEMALE_FIRST_PERSON_MESSAGE];
  }

  return [];
}

/** Editorial consent never releases other evidence failures.
 * @param source - Current chapter
 * @param videoId - Target video
 * @param acceptedVersion - Saved consent digest
 * @returns Remaining blocking messages
 */
export function renderBlockingIssues(source: RenderSource, videoId: number, acceptedVersion?: string): string[] {
  const mismatch = narratorMismatchMessages(source);
  if (!source.elderProfile) return mismatch;

  const accepted = acceptedVersion === heldChapterVersion(source, videoId);
  const issues = lifeElderIssueCodes({ profile: source.elderProfile, content: source.content });
  const overridable = [LifeElderIssue.ChannelCta, LifeElderIssue.NarratorAge];
  const blocking = issues.filter(issue => !accepted || !overridable.includes(issue));

  return [...blocking.map(issue => LIFE_ELDER_ISSUE_MESSAGES[issue]), ...mismatch];
}
