/** Khoá vai trong sổ crew_jobs và cổng QC yêu cầu duyệt tay. */
export const RADIO_EXPORT_CONTRACT = {
  /** Các lượt dựng tay xuất hiện dưới vai Film Editor trong Studio. */
  role: "film-editor",
  /** QC máy hoặc biên tập đang giữ bản nguồn. */
  held: "held",
  /** Đánh dấu QC duyệt qua ngưỡng tự đăng. */
  publish: "publish",
  /** Bản xuất của editor luôn chuyển đến chủ kênh trước khi đăng. */
  approval: "approval",
} as const;

/** Lý do hiển thị khi nút duyệt/đăng của Xưởng phim bị khoá, và thông báo của trang. */
export const EDITOR_DESK_MESSAGE = {
  /** Video đã đăng lên YouTube. */
  published: "Video đã đăng lên YouTube.",
  /** Video đang tải lên YouTube. */
  uploading: "Video đang tải lên YouTube.",
  /** Video đã hẹn giờ đăng. */
  scheduled: "Video đang chờ đăng lên YouTube.",
  /** Chưa có file long.mp4. */
  noExport: "Chưa có bản xuất để duyệt.",
  /** Job xuất đang chạy. */
  exporting: "Đang xuất video, chờ xuất xong rồi duyệt.",
  /** Còn chỉnh sửa chưa nằm trong bản xuất. */
  unexported: "Xuất video để áp dụng chỉnh sửa trước khi duyệt.",
  /** Còn nháp ở màn cũ cho đúng bản xuất đang xem. */
  legacyDraft: "Còn nháp ở màn cũ chưa áp dụng: mở màn cũ để dựng lại hoặc hoàn tác trước khi duyệt.",
  /** Bản xuất ở trạng thái ready nhưng còn cờ chờ duyệt của editor. */
  approvalPending: "Bản xuất đang chờ chủ kênh duyệt ở hàng chờ duyệt.",
  /** Trạng thái còn lại: đang dựng, thất bại, hàng đợi. */
  notReviewable: "Video chưa ở bước duyệt hoặc đăng.",
  /** Không tìm thấy video hoặc không phải Chuyện đời. */
  videoNotFound: "Không tìm thấy video.",
  /** Chưa đăng nhập Studio. */
  unauthorized: "Cần đăng nhập Studio.",
  /** Tiêu đề khi ?v=/?asset= không phải bản hiện tại. */
  staleExportTitle: "Bản xuất được chọn không còn là bản hiện tại",
  /** Mô tả khi ?v=/?asset= không phải bản hiện tại. */
  staleExportHint: "Mở lại bản xuất hiện tại trước khi chỉnh timeline.",
  /** Tiêu đề khi chưa có đoạn nào để chỉnh. */
  noSourceTitle: "Chưa có nguồn dựng",
  /** Giải thích khi chưa có đoạn nào để chỉnh. */
  noSourceHint: "Video chưa có timeline khớp bản xuất nên chưa chỉnh theo cảnh được.",
} as const;
