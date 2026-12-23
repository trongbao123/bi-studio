import { QC_REVIEW_ERROR } from "@/lib/video-review";

/** Tiền tố lý do giữ video khi metadata công khai chưa qua kiểm định. */
export const METADATA_HOLD_REASON = "Metadata chưa đạt";

/** Việc chủ kênh làm được thật khi bị giữ; Studio chưa có chỗ sửa tay tiêu đề/mô tả/thẻ. */
export const METADATA_HOLD_GUIDE = "bấm Dựng lại (Render lại) để AI viết lại, hoặc Duyệt đăng rồi sửa tiêu đề/mô tả/thẻ trong YouTube Studio";

/** Dòng lý do giữ trong `videos.error`; khác lỗi ném `Metadata chưa đạt sau …` ở dấu gạch. */
const METADATA_HOLD_LINE = new RegExp(`^${METADATA_HOLD_REASON} —`, "mu");

/**
 * @param error - `videos.error`, có thể gồm nhiều dòng lý do.
 * @returns Video đang bị giữ vì metadata chưa đạt.
 */
export function isMetadataHoldError(error: string | null | undefined): boolean {
  return METADATA_HOLD_LINE.test(error ?? "");
}

/**
 * @param error - `videos.error` của video đang giữ vì metadata.
 * @returns Lỗi thật của lượt sửa đứng trước lý do metadata; null khi đây chỉ là lý do giữ.
 */
export function failureBeforeHold(error: string | null | undefined): string | null {
  const [first = ""] = (error ?? "").split("\n");
  const isHoldReason = METADATA_HOLD_LINE.test(first) || QC_REVIEW_ERROR.test(first);

  return isMetadataHoldError(error) && !isHoldReason ? first : null;
}

/**
 * @param ids - Video đang chọn để đăng lại hàng loạt.
 * @param pending - Video còn lỗi metadata.
 * @returns Câu hỏi xác nhận, nêu đích danh video còn lỗi.
 */
export function bulkPublishQuestion(ids: readonly number[], pending: ReadonlySet<number>): string {
  const question = `Đăng lại ${ids.length} video?`;
  const flagged = ids.filter((id) => pending.has(id));
  if (!flagged.length) {
    return question;
  }

  const names = flagged.map((id) => `#${id}`).join(", ");

  return `${question}\n\nTiêu đề/mô tả/thẻ CHƯA đạt kiểm định ở: ${names}. Đăng là đăng nguyên bản đó.`;
}

/**
 * @param error - `videos.error` hiện tại.
 * @returns Các lý do còn lại sau khi bỏ dòng metadata; null khi không còn lý do nào.
 */
export function withoutMetadataHold(error: string | null | undefined): string | null {
  const lines = (error ?? "").split("\n").filter((line) => !METADATA_HOLD_LINE.test(line));
  const rest = lines.join("\n");

  return rest || null;
}

/**
 * Hỏi lại trước khi đăng một bản còn lỗi metadata.
 * @param issues - `videos.meta.metadataIssues`; rỗng hoặc thiếu khi metadata đạt.
 * @param confirm - Hộp xác nhận của trình duyệt.
 * @returns Được đăng tiếp.
 */
export function confirmMetadataPublish(issues: readonly string[] | null | undefined, confirm: (message: string) => boolean): boolean {
  if (!issues?.length) {
    return true;
  }

  const detail = issues.join("\n");

  return confirm(`Tiêu đề/mô tả/thẻ CHƯA đạt kiểm định. Vẫn đăng nguyên bản này lên YouTube?\n\n${detail}`);
}
