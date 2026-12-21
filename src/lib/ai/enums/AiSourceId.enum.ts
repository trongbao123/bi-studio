/** Nguồn AI hiển thị trên trang Theo dõi AI. */
export enum AiSourceId {
  /** Gemini qua extension trình duyệt. */
  GeminiWeb = "gweb",
  /** ChatGPT qua extension trình duyệt (vẽ ảnh). */
  ChatGptWeb = "cweb",
  /** Codex CLI gói ChatGPT Plus. */
  Codex = "codex",
  /** Claude CLI gói Pro. */
  Claude = "claude",
  /** Antigravity (Gemini helium). */
  Antigravity = "agy",
  /** Kaggle GPU. */
  Gpu = "gpu",
  /** API trả phí hoặc nguồn ngoài danh sách trên. */
  Api = "api",
  /** Việc chạy trên máy nhà (giọng đọc, QC). */
  Local = "local",
}
