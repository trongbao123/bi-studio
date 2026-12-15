import type { RadioSuggestionRequest } from "@/lib/radio-editor/storage-types";
import { pollRadioSuggestion, requestRadioSuggestion } from "./actions";

/** Tách từng lần kiểm tra để Vercel không phải giữ kết nối khi runner chờ slot. */
const POLL_INTERVAL_MS = 3000;
/** Sau 15 phút có thể mở lại cùng câu để tiếp tục theo dõi job. */
const POLL_TIMEOUT_MS = 900_000;

/** Kết quả chỉ là bản gợi ý. UI lưu lời bằng action riêng khi chủ kênh chấp nhận. */
export async function suggestRadioLine(request: RadioSuggestionRequest): Promise<string> {
  const jobId = await requestRadioSuggestion(request);
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const suggestion = await pollRadioSuggestion({ jobId, videoId: request.videoId });
    if (suggestion !== null) return suggestion;

    await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  throw new Error("Runner đang chờ. Hãy mở lại cùng câu để kiểm tra gợi ý.");
}
