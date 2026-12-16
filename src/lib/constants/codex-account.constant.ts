import { CodexAccountId } from "@/lib/ai/enums/CodexAccountId.enum";

/** Id AI vẽ Codex trong cài đặt AI vẽ ảnh (`ImageProviderId`); một id phủ cả hai acc Pro/Plus. */
export const CODEX_IMAGE_PROVIDER = "codex" as const;

/** Id AI vẽ Cloudflare trong cài đặt AI vẽ ảnh (`ImageProviderId`). */
export const CLOUDFLARE_IMAGE_PROVIDER = "cloudflare" as const;

/** Loại CLI Codex (`CliKind`). */
export const CODEX_CLI_KIND = "codex" as const;

/** Thông tin cố định của một tài khoản Codex: nơi lưu token, khoá lease làm mới token và nhãn ghi hạn mức khi vẽ ảnh. */
export type CodexAccount = {
  /** Định danh tài khoản. */
  id: CodexAccountId;
  /** Tên secret/biến môi trường chứa auth.json của tài khoản. */
  env: string;
  /** Khoá app_settings của lease làm mới token — mỗi tài khoản một khoá để không chặn nhau. */
  leaseKey: string;
  /** Tên model ghi ở `ai_usage` khi tài khoản này vẽ ảnh (trang Hạn mức dựa vào đây để tách Pro/Plus). */
  imageModel: string;
};

/** Hai tài khoản Codex; thứ tự khai báo không có nghĩa, thứ tự vẽ nằm ở `CODEX_DRAW_ORDER`. */
export const CODEX_ACCOUNTS: Record<CodexAccountId, CodexAccount> = {
  [CodexAccountId.Pro]: { id: CodexAccountId.Pro, env: "CODEX_AUTH_JSON", leaseKey: "codex_refresh_lease", imageModel: "gpt-image (gói)" },
  [CodexAccountId.Plus]: { id: CodexAccountId.Plus, env: "CODEX_TEXT_AUTH_JSON", leaseKey: "codex_text_refresh_lease", imageModel: "gpt-image Plus (gói)" },
};

/** Thứ tự thử khi vẽ ảnh: Pro trước, Plus chỉ khi Pro hết lượt hoặc không có. */
export const CODEX_DRAW_ORDER: readonly CodexAccountId[] = [CodexAccountId.Pro, CodexAccountId.Plus];

/** Múi giờ tính "ngày" của trần ảnh Plus. */
export const CODEX_PLUS_DRAW_TIME_ZONE = "Asia/Ho_Chi_Minh";

/** Tiền tố khoá app_settings đếm ảnh Plus đã vẽ trong ngày: `codex_plus_draw:<YYYY-MM-DD giờ VN>`. */
export const CODEX_PLUS_DRAW_COUNT_KEY_PREFIX = "codex_plus_draw:";

/** Khoá app_settings chứa trần ghi đè dạng `{ "limit": số nguyên >= 0 }`. */
export const CODEX_PLUS_DRAW_LIMIT_KEY = "codex_plus_draw_limit";

/**
 * Trần ảnh Plus vẽ mỗi ngày = số ảnh tối đa của một video Chuyện đời (`LIFE_MAX_IMAGES` ở src/lib/story/life.ts: 80;
 * truyện ~96 phút ≈ 77 ảnh). Đủ cứu một video mà không ăn hết bucket việc chữ của acc Plus.
 */
export const CODEX_PLUS_DRAW_DAILY_LIMIT_DEFAULT = 80;
