import type { QcDecision } from "@/lib/crew/qc-score";

/** Tiền tố lý do giữ video khi metadata công khai chưa qua kiểm định; hiện ở mục Gỡ kẹt của Studio. */
export const METADATA_HOLD_REASON = "Metadata chưa đạt";

/** Giới hạn ký tự lý do giữ video gửi Telegram. */
export const METADATA_HOLD_NOTIFY_CHARS = 600;

/** Giới hạn ký tự lỗi kiểm định ghi vào lý do giữ video. */
const METADATA_HOLD_DETAIL_LIMIT = 1500;

/** Đầu vào chốt quyết định cuối của video theo kết quả kiểm định metadata. */
interface MetadataHoldInput {
  /** Quyết định QC video trước khi xét metadata. */
  decision: QcDecision;
  /** Lỗi kiểm định metadata còn lại; rỗng hoặc thiếu khi metadata đạt. */
  issues: readonly string[] | undefined;
}

/** Quyết định cuối và lý do hiển thị cho chủ kênh. */
interface MetadataHoldResult {
  /** `held` khi metadata chưa đạt, ngược lại giữ quyết định QC. */
  decision: QcDecision;
  /** Lý do giữ video; rỗng khi không giữ vì metadata. */
  problems: string[];
}

/**
 * Metadata chưa đạt thì giữ video chờ chủ kênh sửa và tự đăng; không tự đăng bản kém.
 * @param input - Quyết định QC hiện tại và lỗi kiểm định metadata.
 * @returns Quyết định cuối và lý do giữ video.
 */
export function metadataHold({ decision, issues }: MetadataHoldInput): MetadataHoldResult {
  if (!issues?.length) {
    return { decision, problems: [] };
  }

  const detail = issues.join(" ").slice(0, METADATA_HOLD_DETAIL_LIMIT);
  const reason = `${METADATA_HOLD_REASON} — chủ kênh sửa tiêu đề/mô tả/thẻ rồi tự đăng: ${detail}`;

  return { decision: "held", problems: [reason] };
}
