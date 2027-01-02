/** Tiền tố khoá `app_settings` của kho prompt. */
export const PROMPT_DB_KEY_PREFIX = "prompt:";

/** Mẫu LIKE nạp toàn bộ pack bằng một truy vấn. */
export const PROMPT_DB_LIKE_PATTERN = `${PROMPT_DB_KEY_PREFIX}%`;

/** Thời gian giữ pack trong bộ nhớ phía server Next (ms). */
export const PROMPT_CACHE_MS = 60_000;

/** Số ký tự đầu của sha256 làm dấu phiên bản pack trong log. */
export const PROMPT_HASH_LENGTH = 8;

/** Số lần thử lại khi DB lỗi, sau lần đọc đầu tiên. */
export const PROMPT_LOAD_RETRIES = 3;

/** Chờ trước lần thử lại đầu tiên (ms); các lần sau nhân đôi. */
export const PROMPT_RETRY_BASE_MS = 1000;

/** Namespace hợp lệ của khoá prompt (phần trước dấu chấm). */
export const PROMPT_NAMESPACES: readonly string[] = ["life", "story", "history", "true_life", "xianxia", "meta", "image", "crew", "qc", "football", "detective"];

/** Biến trong template: `{{ten}}` gồm chữ, số, gạch dưới. */
export const PROMPT_PLACEHOLDER_SOURCE = String.raw`\{\{(\w+)\}\}`;

/** Biến môi trường trỏ tới file pack private ngoài repo. */
export const PROMPTS_FILE_ENV = "BI_PROMPTS_FILE";

/** Thư mục private mặc định (trong home), ngoài repo. */
export const PRIVATE_DIR_NAME = ".bi-studio-private";

/** Tên file pack private mặc định. */
export const PRIVATE_PACK_FILE_NAME = "prompts.json";

/** Thư mục con chứa golden prompt. */
export const PRIVATE_GOLDEN_DIR_NAME = "golden";

/** Quyền file private: chỉ chủ đọc/ghi. */
export const PRIVATE_FILE_MODE = 0o600;

/** Khoá không còn được đọc; kho đang chạy vẫn có thể còn dòng này. */
export const RETIRED_PROMPT_KEYS: ReadonlySet<string> = new Set(["life.rival_opening_rules", "life.rival_opening_block"]);
