/** Tiền tố lý do giữ video khi metadata công khai chưa qua kiểm định. */
export const METADATA_HOLD_REASON = "Metadata chưa đạt";

/** Việc chủ kênh làm được thật khi bị giữ; Studio chưa có chỗ sửa tay tiêu đề/mô tả/thẻ. */
export const METADATA_HOLD_GUIDE = "bấm Dựng lại để AI viết lại, hoặc Duyệt đăng rồi sửa tiêu đề/mô tả/thẻ trong YouTube Studio";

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

  return confirm(`Tiêu đề/mô tả/thẻ CHƯA đạt kiểm định:\n${detail}\n\nVẫn đăng nguyên bản này lên YouTube?`);
}
