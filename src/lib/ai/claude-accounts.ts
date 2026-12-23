import { AccountUnavailableError } from "./cli-output";
import { QuotaExhaustedError } from "./gemini";

/** Biến môi trường của các acc Claude phụ, theo thứ tự dùng. */
const EXTRA_CLAUDE_TOKEN_ENVS = ["CLAUDE_CODE_OAUTH_TOKEN_2", "CLAUDE_CODE_OAUTH_TOKEN_3"] as const;

/** Lỗi của từng tài khoản Claude không dùng được trong tiến trình này — không thử lại cho tới lượt chạy sau. */
const unavailableClaudeAccounts = new Map<string, Error>();

/**
 * Token gói Claude theo thứ tự dùng: acc phụ (`_2`, `_3`) trước, tài khoản chính cuối cùng.
 * Acc phụ là acc sắp huỷ nên dùng hết lượt trước. Bỏ token rỗng và trùng.
 * @param primary - Token tài khoản chính.
 * @param env - Nguồn biến môi trường chứa token phụ.
 * @returns Các token khác nhau theo thứ tự thử.
 */
export function claudeCredentials(primary: string, env: Record<string, string | undefined> = process.env): string[] {
  const ordered = [...EXTRA_CLAUDE_TOKEN_ENVS.map((name) => env[name]?.trim() ?? ""), primary];
  const present = ordered.filter(Boolean);
  const unique = new Set(present);

  return [...unique];
}

/**
 * Chọn lỗi đại diện khi mọi tài khoản Claude đều không dùng được.
 * @param errors - Lỗi của từng tài khoản theo thứ tự thử.
 * @returns Lỗi hết lượt nếu có, để việc quay về hàng đợi chờ lượt mới; ngược lại là lỗi của tài khoản cuối.
 */
function representativeAccountError(errors: readonly Error[]): Error {
  const quotaError = errors.find((error) => error instanceof QuotaExhaustedError);
  if (quotaError) {
    return quotaError;
  }

  return errors.at(-1) ?? new Error("Chưa có tài khoản Claude nào.");
}

/**
 * Chạy yêu cầu bằng tài khoản Claude đầu tiên còn dùng được; lỗi riêng của tài khoản thì chuyển sang tài khoản kế.
 * @param primary - Token tài khoản chính.
 * @param generate - Gọi Claude bằng một token.
 * @returns Câu trả lời của tài khoản đầu tiên chạy được.
 * @throws Lỗi không thuộc về tài khoản được ném ngay; hết tài khoản thì ném lỗi đại diện.
 */
export async function generateWithClaudeAccounts(primary: string, generate: (account: string) => Promise<string>): Promise<string> {
  const accounts = claudeCredentials(primary);
  for (const [index, account] of accounts.entries()) {
    if (unavailableClaudeAccounts.has(account)) {
      continue;
    }

    try {
      return await generate(account);
    } catch (error) {
      const isAccountError = error instanceof QuotaExhaustedError || error instanceof AccountUnavailableError;
      if (!isAccountError) {
        throw error;
      }

      unavailableClaudeAccounts.set(account, error);
      const reason = error instanceof QuotaExhaustedError ? "hết lượt" : "hết đăng nhập hoặc bị tắt quyền";
      console.warn(`  ↪ Claude tài khoản ${index + 1}/${accounts.length} ${reason}`);
    }
  }

  const accountErrors = accounts.flatMap((account) => unavailableClaudeAccounts.get(account) ?? []);
  throw representativeAccountError(accountErrors);
}
