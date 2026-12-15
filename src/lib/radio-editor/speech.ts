import { RadioEditConflict } from "./storage-error";

/** Tốc độ đọc ước lượng theo số tiếng tiếng Việt, trước khi co thời gian. */
const NARRATION_WORDS_PER_SECOND = 3;
/** Tốc độ phát tối đa của câu thay lời. */
const MAX_SPEECH_TEMPO = 1.25;

/** Số tiếng tối đa có thể đọc trong cửa sổ phụ đề gốc. */
export function radioSpeechWordLimit(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) throw new RadioEditConflict("Khung lời thiếu thời lượng hợp lệ.");

  const wordBudget = seconds * NARRATION_WORDS_PER_SECOND * MAX_SPEECH_TEMPO;

  return Math.floor(wordBudget);
}

/** Lưu và nhận gợi ý dùng cùng giới hạn trên đồng hồ của bản thu. */
export function validateRadioSpeech(text: string, seconds: number) {
  const words = text.trim().split(/\s+/u).filter(Boolean).length;
  const excess = words - radioSpeechWordLimit(seconds);
  if (excess > 0) {
    throw new RadioEditConflict(`Lời quá dài cho khung ${Number(seconds.toFixed(2))} giây, bớt khoảng ${excess} chữ`);
  }
}

/** Dùng độ dài TTS thật để tránh cắt mất đuôi câu khi ước lượng thấp. */
export function radioSpeechTempo(recordedSeconds: number, cueSeconds: number) {
  const rate = recordedSeconds / cueSeconds;
  const fitsCue = Number.isFinite(rate) && rate > 0 && rate <= MAX_SPEECH_TEMPO;
  if (!fitsCue) {
    throw new RadioEditConflict("Bản thu không vừa khung lời ở tốc độ tối đa 1.25×. Hãy rút ngắn câu.");
  }

  return Math.max(1, rate);
}
