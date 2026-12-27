import path from "node:path";
import type { VideoMeta } from "@/db/schema";
import { LIFE_CAPTION_FIELDS } from "@/lib/story/constants/life-publication.constant";
import { downloadReleaseAsset } from "./release";
import { DEFAULT_THUMB, PRIMARY_THUMB_FILE, THUMB_IDS, thumbFile, type ThumbId } from "./thumb-plan";

const APPROVED_COPY_FIELDS = ["title", "tags", "shortTitle", "shortDescription", "lifePublicationAudit"] as const;
const PARAGRAPH_BREAK = "\n\n";
const CREDIT_PARAGRAPH = /^(Nhạc nền|Video nền Pixabay):/u;
const TIMESTAMP_LINE = /^\d{1,2}(:\d{2}){1,2}\s/u;

type MetadataDraft = Pick<VideoMeta, "title" | "description" | "metadataIssues"> & {
  titleAlternatives?: string[];
  passedCaptionFields?: string[];
};

interface ApprovedCopyInput<T extends MetadataDraft> {
  draft: T;
  approved: VideoMeta | null;
}

interface ApprovedThumbnailSource {
  approved: VideoMeta | null;
  assets: Readonly<Record<string, number>>;
}

interface ApprovedThumbsInput extends ApprovedThumbnailSource {
  releaseId: number | null;
  dir: string;
}

interface ThumbnailFile {
  id: ThumbId;
  file: string;
  caption: string;
}

/**
 * @param meta - Meta đang lưu của video.
 * @returns Chính meta đó khi chủ kênh đã duyệt chữ và ảnh; `null` khi chưa duyệt hoặc AI đã viết lại cả truyện sau đó.
 */
export function approvedCopyOf(meta: VideoMeta | null): VideoMeta | null {
  const isApproved = Boolean(meta?.ownerCopyApprovedAt) && !meta?.ownerFeedbackSuperseded;

  return isApproved ? meta : null;
}

function isTimestampList(paragraph: string): boolean {
  const lines = paragraph.split("\n");
  const hasOnlyTimestamps = lines.every((line) => TIMESTAMP_LINE.test(line));

  return hasOnlyTimestamps;
}

function descriptionWithoutBuildParts(description: string): string {
  const paragraphs = description.split(PARAGRAPH_BREAK);
  const written = paragraphs.filter((paragraph) => !CREDIT_PARAGRAPH.test(paragraph) && !isTimestampList(paragraph));

  return written.join(PARAGRAPH_BREAK);
}

function approvedCaptionsOf(approved: VideoMeta): Partial<VideoMeta> & Pick<MetadataDraft, "passedCaptionFields"> {
  const { thumbnailText } = approved;
  if (!thumbnailText) {
    return {};
  }

  const written = LIFE_CAPTION_FIELDS.filter((field) => approved[field]);
  const entries = written.map((field) => [field, approved[field]] as const);
  const captions = Object.fromEntries(entries);

  return { thumbnailTextConfront: thumbnailText, thumbnailTextReversal: thumbnailText, ...captions, passedCaptionFields: [...LIFE_CAPTION_FIELDS] };
}

/**
 * Thay chữ AI bằng chữ đã duyệt trước mọi bước sau, để QC, chữ ảnh và cổng giữ video cùng đọc một bản.
 * Mục lục và ghi công của bản dựng cũ bị bỏ khỏi mô tả vì lượt dựng tự nối phần mới.
 * @param input - Metadata vừa sinh và meta đã duyệt.
 * @returns Metadata mang chữ đã duyệt, không còn lỗi kiểm định của bản AI; nguyên bản khi chưa duyệt.
 */
export function withApprovedCopy<T extends MetadataDraft>({ draft, approved }: ApprovedCopyInput<T>): T {
  if (!approved) {
    return draft;
  }

  const present = APPROVED_COPY_FIELDS.filter((field) => approved[field] !== undefined);
  const entries = present.map((field) => [field, approved[field]] as const);
  const copy = Object.fromEntries(entries);
  const captions = approvedCaptionsOf(approved);
  const description = descriptionWithoutBuildParts(approved.description);

  return { ...draft, lifePublicationAudit: undefined, ...copy, ...captions, description, titleAlternatives: [], metadataIssues: undefined };
}

/**
 * @param source - Meta đã duyệt và danh sách file trên release.
 * @returns `true` khi release còn thumbnail đã duyệt nên phải giữ lại.
 */
export function hasApprovedThumbnail({ approved, assets }: ApprovedThumbnailSource): boolean {
  return Boolean(approved && assets[PRIMARY_THUMB_FILE]);
}

/**
 * Tải thumbnail đã duyệt vào thư mục dựng. Tải lỗi thì ném lỗi, vì vẽ ảnh khác thay là mất ảnh đã duyệt.
 * @param input - Meta đã duyệt, file trên release và thư mục dựng.
 * @returns Các phương án đã duyệt; `null` khi chưa duyệt, ảnh không còn hoặc không có release để tải.
 */
export async function restoreApprovedThumbs({ approved, assets, releaseId, dir }: ApprovedThumbsInput): Promise<ThumbnailFile[] | null> {
  const canRestore = Boolean(releaseId) && hasApprovedThumbnail({ approved, assets });
  if (!canRestore) {
    return null;
  }

  const caption = approved?.thumbnailText ?? "";
  const primary = path.join(dir, PRIMARY_THUMB_FILE);
  await downloadReleaseAsset(assets[PRIMARY_THUMB_FILE], primary);

  const storedIds = THUMB_IDS.filter((id) => assets[thumbFile(id)]);
  const thumbs = storedIds.map((id) => ({ id, file: path.join(dir, thumbFile(id)), caption }));
  for (const { id, file } of thumbs) {
    await downloadReleaseAsset(assets[thumbFile(id)], file);
  }

  return thumbs.length ? thumbs : [{ id: DEFAULT_THUMB, file: primary, caption }];
}
