import { QuotaTone } from "../enums/QuotaTone.enum";

/** Phần trăm đã dùng từ mức này là sắp cạn. */
export const QUOTA_NEAR_EXHAUSTED_AT = 90;

/** Phần trăm đã dùng từ mức này là hết. */
export const QUOTA_OUT_AT = 100;

/** Ngôn ngữ định dạng số. */
export const QUOTA_LOCALE = "vi-VN";

/** Chữ khi nguồn không trả số. */
export const QUOTA_NO_VALUE_TEXT = "—";

/** Nhãn chip theo mức. */
export const QUOTA_TONE_LABEL: Record<QuotaTone, string> = {
  [QuotaTone.Ok]: "Ổn",
  [QuotaTone.NearlyOut]: "Sắp cạn",
  [QuotaTone.Out]: "Hết",
  [QuotaTone.Unknown]: "Chưa có số",
};

/** Màu theo mức, dùng biến token chung có giá trị dự phòng. */
export const QUOTA_TONE_COLOR: Record<QuotaTone, string> = {
  [QuotaTone.Ok]: "var(--ok,#34d399)",
  [QuotaTone.NearlyOut]: "var(--warn,#fbbf24)",
  [QuotaTone.Out]: "var(--bad,#fb7185)",
  [QuotaTone.Unknown]: "var(--muted,#a9a8bd)",
};

/** Id nguồn của 4 thẻ tóm tắt, theo thứ tự hiện, kèm tên thẻ. */
export const QUOTA_SUMMARY_SOURCES: { id: string; title: string }[] = [
  { id: "kaggle", title: "GPU Kaggle" },
  { id: "vidiq", title: "vidIQ" },
  { id: "chatgpt-image", title: "Vẽ ảnh · ChatGPT" },
  { id: "claude-plan", title: "Claude · gói Pro" },
];

/** Múi giờ hiện mốc làm mới. */
export const QUOTA_TIME_ZONE = "Asia/Ho_Chi_Minh";

/** Thang phần trăm của thanh. */
export const QUOTA_PERCENT_SCALE = 100;

/** Định dạng ngày giờ của mốc làm mới. */
export const QUOTA_RESET_FORMAT: Intl.DateTimeFormatOptions = { timeZone: QUOTA_TIME_ZONE, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" };
