import { LIFE_TIME_JUMP_SCAN_WORDS } from "./constants/life-opening.constant";
import { UNICODE_FORM } from "./life-promise";

const DIALOGUE = /“[^”\n]*”|«[^»\n]*»|"[^"\n]*"|^[ \t]*[—–-].*$/gmu;

const SENTENCE_BREAK = /(?<=[.!?…])\s+|\n+/u;

const COUNT = "(?:\\d+|một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười|vài|mấy)";

const UNIT = "(?:ngày|hôm|bữa|tuần|tháng)";

const CONNECTOR = "(?:(?:bởi|vì|số là|chuyện là|thật ra|thì ra|nhưng|mà)\\s+)?(?:(?:mới|chỉ)\\s+)?(?:có\\s+)?";

const COUNTED_PAST_LEAD = new RegExp(
  `^${CONNECTOR}(?:(?:cách đây|trước đó)\\s+${COUNT}\\s+${UNIT}(?:\\s+trước)?|(?:(?:đúng|hơn|gần|khoảng|chừng)\\s+)?${COUNT}\\s+${UNIT}\\s+trước(?:\\s+đó)?)(?:\\s+(?:thôi|đó|đây))?\\s*,`,
  "iu",
);

const BACK_TO_NOW = /(?<!\p{L})(?:vậy mà|bây giờ|giờ đây|còn giờ)(?!\p{L})/iu;

const STORY_START =
  /^(?:(?:và|thế rồi|thật ra|thì ra)\s+)?(?:mọi chuyện|mọi sự|chuyện|câu chuyện|tất cả)\s+(?:thật ra\s+)?(?:đã\s+)?(?:bắt đầu|khởi đầu|khởi nguồn)\s+(?:từ|vào)(?!\p{L})/iu;

const EXPLICIT_REWIND =
  /quay ngược (?:dòng )?thời gian|ngược dòng thời gian|(?:quay|trở)(?: ngược)?(?: trở)? lại (?:cái )?(?:buổi|ngày|hôm|đêm|bữa|sáng|chiều|thời điểm)(?: \p{L}+){0,3}? (?:ấy|đó|trước)(?!\p{L})/iu;

const TIME_JUMP_CUE = /\s*\+\s*['‘“"]Mọi chuyện bắt đầu từ['’”"]/gu;

function jumpsBack(sentence: string): boolean {
  const isCountedLead = COUNTED_PAST_LEAD.test(sentence) && !BACK_TO_NOW.test(sentence);

  return isCountedLead || STORY_START.test(sentence) || EXPLICIT_REWIND.test(sentence);
}

function scannedOpening(content: string): string {
  const words = [...content.matchAll(/\S+/gu)];
  const lastWord = words.at(LIFE_TIME_JUMP_SCAN_WORDS - 1);
  if (!lastWord) {
    return content;
  }

  return content.slice(0, lastWord.index + lastWord[0].length);
}

/** Câu lời kể đầu tiên quay ngược thời gian trong 5 phút đầu; null khi cảnh mở đầu đi liền mạch. */
export function openingTimeJump(content: string): string | null {
  const narration = scannedOpening(content.normalize(UNICODE_FORM)).replace(DIALOGUE, " ");
  const sentences = narration.split(SENTENCE_BREAK).map(sentence => sentence.trim());
  const found = sentences.find(jumpsBack);

  return found ?? null;
}

/** Bỏ cụm mở lùi thời gian khỏi prompt chấm lấy từ kho. */
export function withoutTimeJumpCue(promptSource: string): string {
  return promptSource.replace(TIME_JUMP_CUE, "");
}
