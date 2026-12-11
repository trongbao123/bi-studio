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
 * Cắt `file` theo cửa sổ `[window.from, window.to]` (giây, tuyệt đối), hạ xuống {@link PROXY_HEIGHT}p và giữ nhịp khung hình gốc, giữ tiếng (AAC {@link AUDIO_BITRATE}), ghi ra `out` (mp4). `-ss` đặt TRƯỚC `-i`
 * (input seeking) — vẫn cắt chính xác tới khung hình vì lệnh re-encode (không `-c copy`): ffmpeg tìm
 * keyframe gần nhất trước `-ss` rồi giải mã chính xác tới đúng mốc, nhanh hơn nhiều so với seek sau `-i`
 * trên video dài 45–90+ phút (không phải giải mã từ đầu file mỗi cửa sổ).
 */
export async function makeProxy(file: string, out: string, window: QcWindow): Promise<string> {
  await ffmpeg([
    "-ss", window.from.toFixed(3),
    "-i", file,
    "-t", (window.to - window.from).toFixed(3),
    "-vf", `scale=-2:${PROXY_HEIGHT}`, "-fps_mode", "passthrough",
    "-c:v", "libx264", "-preset", VIDEO_PRESET, "-crf", String(VIDEO_CRF),
    "-c:a", "aac", "-b:a", AUDIO_BITRATE,
    out,
  ]);
  return out;
}

/** Nhịp khung hình của proxy cho VLM: chỉ cần vài khung/giây-chục vì kernel lấy mẫu 1 khung mỗi vài giây. */
const VLM_PROXY_FPS = 0.5;
const VLM_PROXY_CRF = 30;
const VLM_AUDIO_BITRATE = "32k";
const VLM_AUDIO_RATE = 16000;

/** Proxy cho QC bằng VLM (Kaggle): như {@link makeProxy} nhưng 0,5 khung/giây + tiếng mono 16 kHz — vài MB mỗi cửa sổ 10 phút, vừa đường tải lên chậm của Kaggle. */
export async function makeVlmProxy(file: string, out: string, window: QcWindow): Promise<string> {
  await ffmpeg([
    "-ss", window.from.toFixed(3),
    "-i", file,
    "-t", (window.to - window.from).toFixed(3),
    "-vf", `scale=-2:${PROXY_HEIGHT},fps=${VLM_PROXY_FPS}`,
    "-c:v", "libx264", "-preset", VIDEO_PRESET, "-crf", String(VLM_PROXY_CRF),
    "-c:a", "aac", "-b:a", VLM_AUDIO_BITRATE, "-ac", "1", "-ar", String(VLM_AUDIO_RATE),
    out,
  ]);
  return out;
}
