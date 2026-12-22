import { cachedLimits } from "@/lib/cached";
import { HubSignalsView } from "./hub-signals-view";

/**
 * Đọc hạn mức đã nhớ (không gọi YouTube); lỗi thì ghi log và trả null để khối nói chưa đọc được.
 * @returns hàng hạn mức, hoặc null khi lỗi
 */
async function readLimitsOrNull() {
  try {
    return await cachedLimits();
  } catch (error) {
    console.warn("trang Hệ thống: không đọc được hạn mức", error);

    return null;
  }
}

/**
 * Khối tín hiệu hạn mức trên trang Hệ thống.
 * @returns khối tín hiệu
 */
export async function HubSignals() {
  const rows = await readLimitsOrNull();

  return <HubSignalsView rows={rows} />;
}
