import type { EditorPublishDecision } from "@/lib/radio-editor/desk-policy";

/** Nháp ở màn cũ chưa áp dụng, chỉ để báo. */
export interface LegacyDraftNotice {
  /** Số thao tác còn trong nháp. */
  ops: number;
  /** Lối vào màn cũ để xử lý nháp. */
  href: string;
}

/** Dữ liệu tải về và duyệt/đăng do trang tính sau khi xác thực. */
export interface RadioDesk {
  /** Video đang chỉnh. */
  videoId: number;
  /** Bản dài đang xem, null khi chưa có bản xuất. */
  assetId: number | null;
  /** Đường tải bản dài, null khi chưa có bản xuất. */
  downloadUrl: string | null;
  /** Việc chủ kênh làm được với bản đang xem. */
  decision: EditorPublishDecision;
  /** Nháp màn cũ còn hiệu lực. */
  legacyDraft: LegacyDraftNotice | null;
}
