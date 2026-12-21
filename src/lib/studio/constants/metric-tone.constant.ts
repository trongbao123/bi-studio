import { MetricTone } from "../enums/MetricTone.enum";

/** Màu chữ số liệu theo mức, dùng biến token chung. */
export const TONE_COLOR: Record<MetricTone, string> = {
  [MetricTone.Good]: "var(--ok,#34d399)",
  [MetricTone.Mid]: "var(--fg,#eceaf6)",
  [MetricTone.Low]: "var(--bad,#fb7185)",
  [MetricTone.None]: "var(--muted,#a9a8bd)",
};

/** Chữ khi chưa có số liệu. */
export const NO_VALUE_TEXT = "—";

/** Định dạng phần trăm một chữ số thập phân kiểu Việt. */
export const PERCENT_FORMAT = new Intl.NumberFormat("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
