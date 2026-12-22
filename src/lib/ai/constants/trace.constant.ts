import { AiErrorCause } from "../enums/AiErrorCause.enum";
import { AiSourceId } from "../enums/AiSourceId.enum";
import { TraceRange } from "../enums/TraceRange.enum";

/** Tên hiển thị của từng nguồn AI. */
export const SOURCE_LABELS: Record<AiSourceId, string> = {
  [AiSourceId.GeminiWeb]: "Gemini web",
  [AiSourceId.ChatGptWeb]: "ChatGPT web",
  [AiSourceId.Codex]: "Codex",
  [AiSourceId.Claude]: "Claude / Opus",
  [AiSourceId.Antigravity]: "Antigravity",
  [AiSourceId.Gpu]: "Kaggle GPU",
  [AiSourceId.Api]: "API trả phí",
  [AiSourceId.Local]: "Máy nhà",
};

/** Mô tả ngắn từng nguồn dưới tên. */
export const SOURCE_NOTES: Record<AiSourceId, string> = {
  [AiSourceId.GeminiWeb]: "extension, tài khoản phụ",
  [AiSourceId.ChatGptWeb]: "extension vẽ ảnh",
  [AiSourceId.Codex]: "ChatGPT Plus CLI",
  [AiSourceId.Claude]: "gói Pro CLI",
  [AiSourceId.Antigravity]: "agy, Gemini helium",
  [AiSourceId.Gpu]: "render, ảnh, clip",
  [AiSourceId.Api]: "chỉ khi chuỗi AI cho phép",
  [AiSourceId.Local]: "giọng đọc, QC",
};

/** Nhãn nguyên nhân lỗi. */
export const CAUSE_LABELS: Record<AiErrorCause, string> = {
  [AiErrorCause.Quota]: "Hết lượt",
  [AiErrorCause.Connection]: "Mất kết nối",
  [AiErrorCause.Output]: "Đầu ra sai",
  [AiErrorCause.Timeout]: "Hết giờ",
  [AiErrorCause.Other]: "Khác",
};

/** Nhãn cửa sổ thời gian. */
export const RANGE_LABELS: Record<TraceRange, string> = {
  [TraceRange.Day]: "24 giờ",
  [TraceRange.Week]: "7 ngày",
  [TraceRange.Month]: "30 ngày",
};

/** Giá trị "tất cả" của bộ lọc Vai/Nguồn. */
export const FILTER_ALL = "all";
