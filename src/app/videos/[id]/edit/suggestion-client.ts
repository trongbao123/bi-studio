import type { RadioSuggestionRequest } from "@/lib/radio-editor/storage-types";
import { pollRadioSuggestion, requestRadioSuggestion } from "./actions";

/** Tách từng lần kiểm tra để Vercel không phải giữ kết nối khi runner chờ slot. */
const POLL_INTERVAL_MS = 3000;
/** Sau 15 phút có thể mở lại cùng câu để tiếp tục theo dõi job. */
const POLL_TIMEOUT_MS = 900_000;

/** Kết quả chỉ là bản gợi ý. UI lưu lời bằng action riêng khi chủ kênh chấp nhận. */
export async function suggestRadioLine(request: RadioSuggestionRequest): Promise<string> {
  const queued = await requestRadioSuggestion(request);
  if (!queued.ok) throw new Error(queued.message);

  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const poll = await pollRadioSuggestion({ jobId: queued.jobId, videoId: request.videoId });
    if (!poll.ok) throw new Error(poll.message);
    if (poll.suggestion !== null) return poll.suggestion;

    await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  throw new Error("Runner đang chờ. Hãy mở lại cùng câu để kiểm tra gợi ý.");
}
