import type { QcDecision } from "@/lib/crew/qc-score";
import { METADATA_HOLD_GUIDE, METADATA_HOLD_REASON } from "@/lib/story/metadata-hold";
import { LIFE_CAPTION_FIELDS } from "@/lib/story/constants/life-publication.constant";
import { LifePublicationField } from "@/lib/story/enums/LifePublicationField.enum";
import type { VideoMeta } from "@/db/schema";
import { qcDecisionStatus, type QcKeptStatus } from "./crew/qc-outcome";
import type { ThumbId } from "./thumb-plan";

/** Giới hạn ký tự lý do giữ video gửi Telegram. */
export const METADATA_HOLD_NOTIFY_CHARS = 600;

/** Giới hạn ký tự lỗi kiểm định ghi vào lý do giữ video. */
const METADATA_HOLD_DETAIL_LIMIT = 1500;

/** Đầu vào chốt quyết định cuối của video theo kết quả kiểm định metadata. */
interface MetadataHoldInput {
  /** Quyết định QC video trước khi xét metadata. */
  decision: QcDecision;
  /** `videos.meta.metadataIssues`; rỗng hoặc thiếu khi metadata đạt. */
  issues: readonly string[] | undefined;
  /** Lý do giữ đã có từ QC. */
  problems?: readonly string[];
}

/** Quyết định cuối và lý do hiển thị cho chủ kênh. */
interface MetadataHoldResult {
  /** `held` khi metadata chưa đạt, ngược lại giữ quyết định QC. */
  decision: QcDecision;
  /** Lý do giữ video, lý do metadata đứng đầu. */
  problems: string[];
}

/**
 * Cổng chung của mọi đường đổi trạng thái: metadata chưa đạt thì giữ video chờ chủ kênh tự bấm đăng.
 * @param input - Quyết định QC, lỗi metadata đã lưu và lý do QC.
 * @returns Quyết định cuối và lý do giữ video.
 */
export function metadataHold({ decision, issues, problems = [] }: MetadataHoldInput): MetadataHoldResult {
  if (!issues?.length) {
    return { decision, problems: [...problems] };
  }

  const held = [...metadataHoldReasons(issues), ...problems];

  return { decision: "held", problems: held };
}

/**
 * @param issues - `videos.meta.metadataIssues`.
 * @returns Dòng lý do giữ; rỗng khi metadata đạt.
 */
export function metadataHoldReasons(issues: readonly string[] | undefined): string[] {
  if (!issues?.length) {
    return [];
  }

  const detail = issues.join(" ").replace(/\s+/gu, " ").slice(0, METADATA_HOLD_DETAIL_LIMIT);
  const reason = `${METADATA_HOLD_REASON} — ${METADATA_HOLD_GUIDE}. Lỗi: ${detail}`;

  return [reason];
}

/**
 * Đè trạng thái của đường xuất chỉ dựa vào QC hình/tiếng.
 * @param issues - `videos.meta.metadataIssues`.
 * @returns Trạng thái giữ kèm lý do; rỗng khi metadata đạt.
 */
export function heldExportPatch(issues: readonly string[] | undefined): { status?: QcKeptStatus; error?: string } {
  const [reason] = metadataHoldReasons(issues);
  if (!reason) {
    return {};
  }

  const { decision } = metadataHold({ decision: "publish", issues });
  const status = qcDecisionStatus(decision);

  return { status, error: reason };
}

/** Phương án thumbnail in câu nào; A lùi về câu chính khi thiếu câu đối đầu. */
const CAPTION_FIELD_OF: Record<ThumbId, (typeof LIFE_CAPTION_FIELDS)[number]> = {
  a: LifePublicationField.ThumbnailTextConfront,
  b: LifePublicationField.ThumbnailText,
  c: LifePublicationField.ThumbnailTextReversal,
};

/**
 * Sau bản trượt, câu đã đạt vẫn in nguyên; meta của câu trượt phải ghi đúng chữ đã in trên ảnh.
 * @param passed - Các câu đạt kiểm định; thiếu khi cả bộ metadata đạt hoặc không kiểm từng câu.
 * @param thumbs - Ảnh đã dựng và chữ in trên từng ảnh.
 * @returns Phần meta cần ghi đè.
 */
export function printedCaptionPatch(passed: readonly string[] | undefined, thumbs: readonly { id: ThumbId; caption: string }[]): Partial<VideoMeta> {
  if (!passed) {
    return {};
  }

  const rejected = thumbs.filter(({ id }) => !passed.includes(CAPTION_FIELD_OF[id]));
  const entries = rejected.map(({ id, caption }) => [CAPTION_FIELD_OF[id], caption] as const);
  const patch = Object.fromEntries(entries);

  return patch;
}

/** Phần metadata công khai đang hiển thị trên YouTube. */
const PUBLISHED_COPY_FIELDS = ["title", "description", "tags", "shortTitle", "shortDescription", "lifePublicationAudit", "lifeMetadataVersion"] as const;

/**
 * Dựng lại video đã đăng mà metadata mới trượt: giữ bản đang đăng.
 * @param meta - Meta của lượt dựng mới.
 * @param published - Meta đang đăng.
 * @returns Meta mới với tiêu đề/mô tả/thẻ và lỗi kiểm định của bản đang đăng.
 */
export function keepPublishedCopy(meta: VideoMeta, published: VideoMeta): VideoMeta {
  const present = PUBLISHED_COPY_FIELDS.filter((field) => published[field] !== undefined);
  const entries = present.map((field) => [field, published[field]] as const);
  const copy = Object.fromEntries(entries);

  return { ...meta, ...copy, metadataIssues: published.metadataIssues };
}

/** Đoạn ghi công nhạc hoặc clip nền trong mô tả. */
const CREDIT_PARAGRAPH = /^(Nhạc nền|Video nền Pixabay):/u;

/** Ranh giới giữa các đoạn mô tả. */
const PARAGRAPH_BREAK = "\n\n";

/**
 * Chữ giữ theo bản đang đăng nhưng ghi công phải là của bản dựng mới, vì `replace:` đăng file mới.
 * @param kept - Meta đã giữ bản đang đăng.
 * @param built - Meta của lượt dựng, có ghi công đúng.
 * @returns Meta với mô tả đã thay đoạn ghi công.
 */
export function withBuildCredits(kept: VideoMeta, built: VideoMeta): VideoMeta {
  const body = kept.description.split(PARAGRAPH_BREAK).filter((paragraph) => !CREDIT_PARAGRAPH.test(paragraph));
  const credits = built.description.split(PARAGRAPH_BREAK).filter((paragraph) => CREDIT_PARAGRAPH.test(paragraph));
  const description = [...body, ...credits].join(PARAGRAPH_BREAK);

  return { ...kept, description };
}
