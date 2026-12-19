/** Bảng việc AI — nguồn duy nhất cho chuỗi AI mặc định và chính sách của từng việc. Thuần, không đụng DB. */

import type { ProviderId, Route } from "./routing";

export type AiJobGroup = "content" | "production" | "post" | "growth" | "engineering";
/** `local`: việc chạy bằng engine cài sẵn (giọng đọc, QC) — không có chuỗi AI văn bản, không rơi sang cloud. */
export type AiJobKind = "text" | "local";

export type AiJobDef = {
  label: string;
  group: AiJobGroup;
  kind: AiJobKind;
  /** Chuỗi mặc định theo thứ tự thử; rỗng với việc `local`. */
  chain: readonly Route[];
  /** Cho phép route Claude Opus (hoặc claude-cli không ghi model) trong chuỗi hiệu lực. */
  allowOpus: boolean;
  /** Engine cố định của việc `local`. */
  localEngine?: string;
  /** Chỉ các nhà cung cấp này được xuất hiện trong chuỗi (việc cần file/CLI riêng, vd colorist cần Gemini CLI). */
  allowedProviders?: readonly ProviderId[];
};

const OPUS: Route = { provider: "claude-cli", model: "opus" };
const SONNET: Route = { provider: "claude-cli", model: "sonnet" };
const ASTRA: Route = { provider: "codex-cli", model: "gpt-6.2-astra" };
const CODEX: Route = { provider: "codex-cli", model: "" };
/** Gemini nhẹ qua Antigravity (gemini-4-carbon-medium đã bị bỏ 12/2026). */
const GEMINI_LIGHT: Route = { provider: "gemini-cli", model: "gemini-helium-medium" };
/** Gemini viết chương mức cao qua Antigravity (gemini-4-neon-high đã bị bỏ 12/2026). */
const GEMINI_WRITER_HIGH: Route = { provider: "gemini-cli", model: "gemini-helium-high" };
const GEMINI_WRITER_MEDIUM: Route = GEMINI_LIGHT;

type TextJobInput = { label: string; group: AiJobGroup; chain: readonly Route[]; allowOpus?: boolean; allowedProviders?: readonly ProviderId[] };

const textJob = ({ allowOpus = false, ...rest }: TextJobInput): AiJobDef => ({ kind: "text", allowOpus, ...rest });
const localJob = (label: string, group: AiJobGroup, localEngine: string): AiJobDef => ({
  label,
  group,
  kind: "local",
  chain: [],
  allowOpus: false,
  localEngine,
});

export const AI_JOBS = {
  director: textJob({ label: "Giám đốc (chia cảnh truyện)", group: "content", chain: [OPUS, ASTRA], allowOpus: true }),
  "story-architect": textJob({ label: "Kiến trúc sư truyện", group: "content", chain: [OPUS, ASTRA], allowOpus: true }),
  "story-bible": textJob({ label: "Story bible", group: "content", chain: [SONNET, GEMINI_LIGHT] }),
  outline: textJob({ label: "Dàn ý", group: "content", chain: [OPUS, ASTRA], allowOpus: true }),
  /** clean-scan-allow: "content" is the AI job group, independent of the identically named chapter form field. */
  writer: textJob({ label: "Viết chương", group: "content", chain: [GEMINI_WRITER_HIGH, GEMINI_WRITER_MEDIUM, OPUS, CODEX], allowOpus: true }),
  hook: textJob({ label: "Mở đầu / hook", group: "content", chain: [OPUS, ASTRA], allowOpus: true }),
  "script-doctor": textJob({ label: "Script Doctor (viết lại)", group: "content", chain: [OPUS, ASTRA], allowOpus: true }),
  "fact-check": textJob({ label: "Soát sự thật", group: "content", chain: [GEMINI_LIGHT, CODEX] }),
  summary: textJob({ label: "Tóm tắt", group: "content", chain: [GEMINI_LIGHT, SONNET] }),
  seo: textJob({ label: "Tiêu đề / mô tả / chữ thumbnail", group: "growth", chain: [CODEX, GEMINI_LIGHT] }),
  "film-director": textJob({ label: "Film Director (storyboard)", group: "production", chain: [ASTRA, OPUS], allowOpus: true }),
  "film-editor": textJob({ label: "Film Editor (cửa sổ + cold open)", group: "production", chain: [ASTRA, OPUS], allowOpus: true }),
  "technical-editor": textJob({ label: "Technical Editor (sửa EDL)", group: "production", chain: [CODEX, SONNET] }),
  voice: localJob("Giọng đọc", "production", "VieNeu-TTS"),
  "video-qc": localJob("Kiểm định video", "post", "Qwen3-VL-2B Q4_K_M + faster-whisper small"),
  render: localJob("Dựng hình", "production", "FFmpeg + Three.js"),
  "script-critic": textJob({ label: "Chấm kịch bản", group: "content", chain: [CODEX, GEMINI_LIGHT] }),
  "outline-doctor": textJob({ label: "Chấm dàn ý", group: "content", chain: [CODEX, GEMINI_LIGHT] }),
  "opening-grader": textJob({ label: "Chấm mở đầu", group: "content", chain: [CODEX, GEMINI_LIGHT] }),
  "voice-cast": textJob({ label: "Phân vai giọng", group: "production", chain: [GEMINI_LIGHT, CODEX] }),
  "hook-line-picker": textJob({ label: "Chọn câu hook", group: "growth", chain: [CODEX, GEMINI_LIGHT] }),
  "scene-prompts": textJob({ label: "Prompt ảnh / chuyển động", group: "production", chain: [GEMINI_LIGHT, CODEX] }),
  "reference-analyst": textJob({ label: "Phân tích truyện tham chiếu", group: "content", chain: [GEMINI_LIGHT, CODEX] }),
  "trend-analyst": textJob({ label: "Phân tích xu hướng", group: "growth", chain: [GEMINI_LIGHT, CODEX] }),
  analyst: textJob({ label: "Phân tích kênh", group: "growth", chain: [CODEX, GEMINI_LIGHT] }),
  producer: textJob({ label: "Producer (bản tin hằng ngày)", group: "growth", chain: [CODEX, GEMINI_LIGHT] }),
  retention: textJob({ label: "Giữ chân người xem", group: "growth", chain: [CODEX], allowedProviders: ["codex-cli", "claude-cli"] }),
  colorist: textJob({ label: "Chỉnh màu", group: "post", chain: [GEMINI_LIGHT], allowedProviders: ["gemini-cli"] }),
  researcher: textJob({ label: "Nghiên cứu (sau Grok)", group: "content", chain: [GEMINI_LIGHT, CODEX] }),
} as const satisfies Record<string, AiJobDef>;

export type AiJobId = keyof typeof AI_JOBS;

export const AI_JOB_IDS = Object.keys(AI_JOBS) as AiJobId[];

/** Type guard cho id đến từ biên không tin cậy (form, URL, JSON đã lưu); chỉ nhận khoá của `AI_JOBS`. */
export function isAiJobId(value: unknown): value is AiJobId {
  return typeof value === "string" && Object.hasOwn(AI_JOBS, value);
}

/** Định nghĩa một việc theo id đã hợp lệ. */
export function jobById(id: AiJobId): AiJobDef {
  return AI_JOBS[id];
}
