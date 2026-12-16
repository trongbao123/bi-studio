import { QuotaExhaustedError } from "@/lib/ai/gemini";
import { refundPlusDraw, tryReservePlusDraw } from "@/lib/ai/codex-plus-draw";
import { CodexAccountId } from "@/lib/ai/enums/CodexAccountId.enum";
import { CODEX_ACCOUNTS, CODEX_DRAW_ORDER, type CodexAccount } from "@/lib/constants/codex-account.constant";

/** Đầu vào vẽ một ảnh qua các acc Codex. */
export type CodexAccountDrawInput = {
  /** Tên model ghi hạn mức khi acc Pro vẽ (theo cài đặt AI vẽ ảnh). */
  proModel: string;
  /** Vẽ một ảnh bằng `account` và ghi vào file; ném QuotaExhaustedError khi acc hết lượt. */
  draw: (account: CodexAccount, model: string) => Promise<void>;
  /** Lỗi này có đốt lượt của gói không (vd kiểm duyệt: OpenAI vẫn tính một lượt vẽ). Có thì KHÔNG hoàn suất trần của Plus. */
  errorSpendsQuota: (error: unknown) => boolean;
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

/**
 * Giữ một suất vẽ cho `account` trước khi gọi CLI. Pro không bị trần nên luôn được. Plus chung bucket với việc chữ nên phải
 * giữ suất trong trần ngày; hết trần thì đánh dấu Plus hết cho cả lượt chạy (không hỏi DB lại ở mỗi ảnh) và ghi log.
 */
async function tryReserveDrawSlot(account: CodexAccount): Promise<boolean> {
  if (account.id !== CodexAccountId.Plus) return true;

  const reserved = await tryReservePlusDraw();
  if (reserved) return true;

  exhaustedAccounts.add(account.id);
  console.warn("⚠ Acc Codex Plus chạm trần ảnh/ngày — bỏ qua cho các ảnh còn lại của lượt dựng");

  return false;
}

/**
 * Lượt Plus hỏng vì lỗi không đốt bucket (401, token hỏng, mạng…) thì hoàn suất để lượt hỏng không ăn trần 80/ngày.
 * Chọn hoàn suất thay vì "đánh dấu Plus hỏng sau N lỗi": mỗi lượt hỏng trả lại đúng suất nó giữ, không cần ngưỡng N tự đặt,
 * và Plus hỏng thật thì lỗi vẫn ném ra ở mỗi ảnh như Pro hỏng.
 */
async function refundSlotOnPlainFailure(account: CodexAccount, error: unknown, errorSpendsQuota: (error: unknown) => boolean): Promise<void> {
  if (account.id !== CodexAccountId.Plus) return;
  if (errorSpendsQuota(error)) return;

  await refundPlusDraw();
}

/**
 * Vẽ một ảnh bằng Codex: Pro trước, Plus chỉ khi Pro hết lượt hoặc không có. Lỗi KHÁC hết lượt (kiểm duyệt, thiếu công cụ
 * vẽ…) ném ra ngay để giữ cách xử lý cũ, không nhảy sang acc khác. Trả tên model đã vẽ.
 */
export async function drawOnCodexAccounts(accountDraw: CodexAccountDrawInput): Promise<string> {
  const quotaErrors: unknown[] = [];
  for (const account of drawableAccounts()) {
    if (!(await tryReserveDrawSlot(account))) {
      quotaErrors.push(new QuotaExhaustedError("Acc Codex Plus chạm trần ảnh vẽ hôm nay"));
      continue;
    }
    const model = modelOf(account, accountDraw.proModel);
    try {
      await accountDraw.draw(account, model);
      return model;
    } catch (error) {
      if (!(error instanceof QuotaExhaustedError)) {
        await refundSlotOnPlainFailure(account, error, accountDraw.errorSpendsQuota);
        throw error;
      }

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
