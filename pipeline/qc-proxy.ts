// Bản proxy để gửi Gemini xem QC AI (Task 9 §8.2) — nhẹ (480p, bitrate thấp) để vừa giới hạn upload, vẫn giữ
// tiếng (giọng đọc/nhạc/SFX) để Gemini chấm được `voice`/`musicSfx`. Cắt đúng cửa sổ ~10 phút đang QC, không
// phải cả video (video lịch sử/chuyện đời dài 45–90+ phút, QC AI chia cửa sổ — xem `src/lib/ai/gemini-video.ts`).
import type { QcWindow } from "@/lib/ai/gemini-video";
import { ffmpeg } from "./ffmpeg";

/** Chiều cao khung hình bản proxy — đủ để Gemini đọc chữ/mặt người, nhẹ hơn nhiều bản gốc 1080p/4K. */
const PROXY_HEIGHT = 480;
const AUDIO_BITRATE = "64k";
const VIDEO_PRESET = "veryfast";
const VIDEO_CRF = 28;

/**
 * Cắt `file` theo cửa sổ `[window.from, window.to]` (giây, tuyệt đối), hạ xuống {@link PROXY_HEIGHT}p,
 * giữ tiếng (AAC {@link AUDIO_BITRATE}), ghi ra `out` (mp4). Seek đặt sau `-i` để cắt chính xác tới khung hình
 * (video dài, không chấp nhận lệch vài giây vì mốc lỗi Gemini trả về phải khớp giây tuyệt đối của video gốc).
 */
export async function makeProxy(file: string, out: string, window: QcWindow): Promise<string> {
  await ffmpeg([
    "-i", file,
    "-ss", window.from.toFixed(3),
    "-to", window.to.toFixed(3),
    "-vf", `scale=-2:${PROXY_HEIGHT}`,
    "-c:v", "libx264", "-preset", VIDEO_PRESET, "-crf", String(VIDEO_CRF),
    "-c:a", "aac", "-b:a", AUDIO_BITRATE,
    out,
  ]);
  return out;
}
