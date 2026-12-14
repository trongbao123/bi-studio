import { stripLifeMarkers } from "@/lib/story/life-teaser";
import type { Cue } from "./text";

/**
 * Lời đọc video chương = đúng nội dung chương. KHÔNG đọc "<tên truyện>. Chương N: <tên chương>." ở đầu nữa:
 * số liệu 11/2026 cho thấy 10 giây đọc tên làm mất 40% người xem ở giây 10–20. Tên chương vẫn hiện bằng chữ (title card, mục lục).
 */
export function chapterNarration(content: string) {
  return stripLifeMarkers(content).trim();
}

/**
 * Mốc phụ đề dùng để dựng: ưu tiên `alignedCues` (WhisperX căn theo giọng thật, §7.2) khi có — `cues` dựng từ
 * silencedetect chỉ là máy đoán theo khoảng lặng, lệch hơn so với lời đọc thật.
 */
export function effectiveCues(cues: Cue[], alignedCues: Cue[] | null): Cue[] {
  return alignedCues?.length ? alignedCues : cues;
}
