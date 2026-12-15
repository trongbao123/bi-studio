import { LifeElderRewriteState } from "../enums/LifeElderRewriteState.enum";

/** Owner-facing next steps for each held elder rewrite state. */
export const CHAPTER_REWRITE_MESSAGES: Partial<Record<LifeElderRewriteState, string>> = {
  [LifeElderRewriteState.AwaitingApproval]: "Bản tuổi già đã viết xong. Kiểm tra nội dung rồi bấm Duyệt chương để tạo video thay thế; bản gốc tiếp tục được giữ.",
  [LifeElderRewriteState.Conflict]: "Nguồn chương đã đổi trong lúc viết lại. Chủ kênh cần chọn nguồn hiện tại để thử lại hoặc khôi phục bản sao lưu.",
  [LifeElderRewriteState.Failed]: "Lượt viết lại chưa thành công. Video tiếp tục được giữ để thử lại hoặc chờ chủ kênh xử lý.",
  [LifeElderRewriteState.Pending]: "Video đang được giữ trong hàng viết lại tuổi già. Sau khi viết xong, chủ kênh cần kiểm tra và duyệt chương trước khi dựng.",
  [LifeElderRewriteState.Generating]: "Truyện tuổi già đang được viết lại. Sau khi viết xong, chủ kênh cần kiểm tra và duyệt chương trước khi dựng.",
};
/** Legacy rewrite gates release automatically after a passing result. */
export const CHAPTER_LEGACY_REWRITE_MESSAGE = "Video của chương này bị giữ lại vì truyện đang được viết lại hoặc chưa qua cổng kịch bản. Video tự vào hàng dựng khi truyện qua cổng kịch bản.";
