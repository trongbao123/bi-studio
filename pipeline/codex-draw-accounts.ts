import { QuotaExhaustedError } from "@/lib/ai/gemini";
import { tryReservePlusDraw } from "@/lib/ai/codex-plus-draw";
import { CodexAccountId } from "@/lib/ai/enums/CodexAccountId.enum";
import { CODEX_ACCOUNTS, CODEX_DRAW_ORDER, type CodexAccount } from "@/lib/constants/codex-account.constant";

/** Đầu vào vẽ một ảnh qua các acc Codex. */
export type CodexAccountDrawInput = {
  /** Tên model ghi hạn mức khi acc Pro vẽ (theo cài đặt AI vẽ ảnh). */
  proModel: string;
  /** Vẽ một ảnh bằng `account` và ghi vào file; ném QuotaExhaustedError khi acc hết lượt. */
  draw: (account: CodexAccount, model: string) => Promise<void>;
};

/**
 * Acc Codex đã báo hết lượt (hoặc Plus chạm trần ngày) trong lượt chạy này. Tách theo tài khoản: Pro hết thì Plus vẫn vẽ,
 * và AI vẽ `codex` chỉ hết khi cả hai acc đều hết.
 */
const exhaustedAccounts = new Set<CodexAccountId>();

/** Acc có đăng nhập (secret đã nạp) và chưa hết lượt trong lượt chạy, theo thứ tự thử. */
function drawableAccounts(): CodexAccount[] {
  const ordered = CODEX_DRAW_ORDER.map((id) => CODEX_ACCOUNTS[id]);

  return ordered.filter((account) => Boolean(process.env[account.env]) && !exhaustedAccounts.has(account.id));
}

/** Tên model ghi hạn mức: Pro theo cài đặt, Plus theo nhãn riêng để trang Hạn mức tách được hai acc. */
function modelOf(account: CodexAccount, proModel: string): string {
  if (account.id === CodexAccountId.Pro) return proModel;

  return account.imageModel;
}

/** Plus chung bucket với việc chữ nên mỗi ảnh phải đặt chỗ trong trần ngày; Pro không bị trần. */
async function accountHasBudget(account: CodexAccount): Promise<boolean> {
  if (account.id !== CodexAccountId.Plus) return true;

  const reserved = await tryReservePlusDraw();
  if (reserved) return true;

  exhaustedAccounts.add(account.id);
  console.warn("⚠ Acc Codex Plus chạm trần ảnh/ngày — bỏ qua cho các ảnh còn lại của lượt dựng");

  return false;
}

/**
 * Vẽ một ảnh bằng Codex: Pro trước, Plus chỉ khi Pro hết lượt hoặc không có. Lỗi KHÁC hết lượt (kiểm duyệt, thiếu công cụ
 * vẽ…) ném ra ngay để giữ cách xử lý cũ, không nhảy sang acc khác. Trả tên model đã vẽ.
 */
export async function drawOnCodexAccounts(accountDraw: CodexAccountDrawInput): Promise<string> {
  const quotaErrors: unknown[] = [];
  for (const account of drawableAccounts()) {
    if (!(await accountHasBudget(account))) {
      quotaErrors.push(new QuotaExhaustedError("Acc Codex Plus chạm trần ảnh vẽ hôm nay"));
      continue;
    }
    const model = modelOf(account, accountDraw.proModel);
    try {
      await accountDraw.draw(account, model);
      return model;
    } catch (error) {
      if (!(error instanceof QuotaExhaustedError)) throw error;

      exhaustedAccounts.add(account.id);
      quotaErrors.push(error);
      console.warn(`⚠ Acc Codex ${account.id} hết lượt vẽ — bỏ qua cho các ảnh còn lại của lượt dựng`);
    }
  }

  throw quotaErrors.at(-1) ?? new QuotaExhaustedError("Không còn acc Codex nào để vẽ ảnh");
}

/** Có acc Codex nào (Pro hoặc Plus) đã đăng nhập để vẽ không. */
export function hasCodexAccount(): boolean {
  return CODEX_DRAW_ORDER.some((id) => Boolean(process.env[CODEX_ACCOUNTS[id].env]));
}
