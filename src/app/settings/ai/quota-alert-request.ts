import { setQuotaAlertPrefAction } from "./quota-alert-action";

/** Kết quả đổi công tắc. */
export interface QuotaAlertChangeResult {
  /** Máy chủ đã lưu giá trị mới. */
  applied: boolean;
  /** Lời báo cho chủ kênh. */
  message: string;
}

/** Lời báo khi không gọi được máy chủ. */
const SAVE_FAILED_MESSAGE = "Không lưu được. Kiểm tra mạng rồi thử lại.";

/**
 * Gửi giá trị công tắc lên máy chủ; lỗi từ action hay mạng đều thành kết quả chưa lưu, không ném.
 * @param enabled - giá trị mong muốn
 * @returns đã lưu hay chưa kèm lời báo
 */
export async function requestQuotaAlertChange(enabled: boolean): Promise<QuotaAlertChangeResult> {
  try {
    const actionState = await setQuotaAlertPrefAction(enabled);
    if (actionState.error) {
      return { applied: false, message: actionState.error };
    }

    return { applied: true, message: actionState.ok ?? "" };
  } catch (error) {
    console.warn("công tắc hạn mức sắp cạn: gọi máy chủ lỗi", error);

    return { applied: false, message: SAVE_FAILED_MESSAGE };
  }
}
