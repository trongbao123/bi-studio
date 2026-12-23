import type { NarratorChoice } from "@/lib/tts/vieneu-voices";
import type { NarratorKind } from "./tts-used";

/** Series của video trên màn flow cùng lựa chọn giọng đọc và đăng bài. */
export interface FlowSeries {
  /** ID series. */
  id: number;
  /** Tên series. */
  title: string;
  /** Thể loại bộ; cùng khoá kênh quyết định bộ có pipeline riêng hay không. */
  genre?: string;
  /** Bản tin bóng đá của video đang xem đã quá hạn đăng. */
  approvalExpired?: boolean;
  /** Series thuộc thể loại Chuyện đời (isLifeStory); quyết định màn chỉnh video. */
  life: boolean;
  /** Trích đoạn bible của series. */
  bibleExcerpt: string;
  /** Chỉ dẫn giọng riêng của bộ; null = chưa đặt (hoặc chỉ là mặc định của bộ tiên hiệp). */
  voiceStyle: string | null;
  /** Giọng TTS cài đặt của bộ. */
  ttsVoice: string;
  /** Thể loại quyết định giọng nào thật sự đọc: chuyện đời / lịch sử → VieNeu, còn lại → Gemini. */
  narratorKind: NarratorKind;
  /** Người kể VieNeu đã chọn cho bộ (ô trống = mặc định). */
  narrators: NarratorChoice;
  /** Bộ có làm video Short. */
  makeShort: boolean;
  /** Bộ tự đăng. */
  autoPublish: boolean;
}
