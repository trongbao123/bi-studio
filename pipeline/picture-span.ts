import { RADIO_ENCODER } from "./constants/radio-compositor.constant";

/** Khoảng hình cần cắt từ media nguồn. */
interface PictureSpanRange {
  /** File media nguồn. */
  file: string;
  /** Mốc đầu tính bằng giây. */
  start: number;
  /** Mốc cuối tính bằng giây. */
  end: number;
}

/** Lệnh cắt một khoảng giữ nguyên fps nguồn, cùng CRF/preset với bản dựng gốc. */
export function pictureSpanArgs(span: PictureSpanRange, fps: number, out: string) {
  const frames = Math.round(span.end * fps) - Math.round(span.start * fps);
  const seek = Math.round(span.start * fps) / fps;

  return ["-ss", String(seek), "-i", span.file, "-map", "0:v:0", "-frames:v", String(frames),
    "-vf", `fps=${fps},scale=1920:1080,setsar=1`, ...RADIO_ENCODER, out];
}
