import { LIFE_TIME_JUMP_SCAN_WORDS } from "./constants/life-opening.constant";
import { UNICODE_FORM } from "./life-promise";

const DIALOGUE = /“[^”\n]*”|«[^»\n]*»|"[^"\n]*"|^[ \t]*[—–-].*$/gmu;

const SENTENCE_BREAK = /(?<=[.!?…])\s+|\n+/u;

const NUMBER = "(?:\\d+|một|mốt|hai|ba|bốn|tư|năm|lăm|sáu|bảy|tám|chín|mười|mươi|chục|vài|mấy|nửa)";

const COUNT = `${NUMBER}(?:\\s+${NUMBER})*`;

const UNIT = "(?:ngày|hôm|bữa|tuần|tháng)(?:\\s+(?:lễ|trời))?";

const APPROXIMATELY = "(?:(?:đúng|hơn|gần|khoảng|chừng|độ)\\s+)?";

const BEFORE = "(?:về\\s+)?trước(?!\\p{L}|\\s+(?:khi|ngày|lúc|giờ|mặt|mắt|cửa|nhà|sân|tết|lễ)(?!\\p{L}))(?:\\s+(?:đó|đây))?";

const CONNECTOR = "(?:(?:bởi|vì|số là|chuyện là|thật ra|thì ra|nhưng|mà|còn)\\s+)?(?:(?:vào|hồi)\\s+)?(?:(?:mới|chỉ)\\s+)?(?:có\\s+)?";

const SINCE_THEN = `(?:cách đây|cách đó|trước đó)\\s+${APPROXIMATELY}${COUNT}\\s+${UNIT}(?!\\p{L})`;

const COUNTED_BEFORE = `${APPROXIMATELY}${COUNT}\\s+${UNIT}\\s+${BEFORE}`;

const LAST_PERIOD = `(?:tuần|tháng|hôm|bữa)\\s+${BEFORE}`;

const COUNTED_PAST_LEAD = new RegExp(`^${CONNECTOR}(?:${SINCE_THEN}|${COUNTED_BEFORE}|${LAST_PERIOD})`, "iu");

const BACK_TO_NOW = /(?<!\p{L})(?:vậy mà|bây giờ|giờ đây|còn giờ)(?!\p{L})/iu;

const STORY_START =
  /^(?:(?:và|thế rồi|thật ra|thì ra)\s+)?(?:mọi chuyện|mọi sự|chuyện|câu chuyện|tất cả)\s+(?:thật ra\s+)?(?:đã\s+)?(?:bắt đầu|khởi đầu|khởi nguồn)\s+(?:từ|vào|cách đây)(?!\p{L})/iu;

const STORY_SINCE_WHEN =
  /^(?:(?:và|thế rồi|thật ra|thì ra)\s+)?(?:mọi chuyện|chuyện|câu chuyện)\s+(?:thật ra\s+)?(?:đã\s+)?(?:bắt đầu|khởi đầu|khởi nguồn)\s+(?:khi|lúc)(?!\p{L})/iu;

const PAST_MARKER = new RegExp(`(?<!\\p{L})(?:hồi đó|hồi ấy|ngày đó|ngày ấy|năm ngoái|trước đó|trước đây|cách đây|cách đó|${COUNTED_BEFORE}|${LAST_PERIOD})`, "iu");

const TOLD_REWIND = /quay ngược (?:dòng )?thời gian|ngược dòng thời gian/iu;

const NARRATOR_REWIND =
  /(?:^|(?<!\p{L})(?:xin|chúng ta|hãy|để hiểu[^.]*?,)\s+(?:được\s+)?)(?:quay|trở)(?: ngược)?(?: trở)? lại (?:cái )?(?:buổi|ngày|hôm|đêm|bữa|sáng|chiều|thời điểm)(?: \p{L}+){0,3}? (?:ấy|đó|trước)(?!\p{L})/iu;

function jumpsBack(sentence: string): boolean {
  const isCountedLead = COUNTED_PAST_LEAD.test(sentence) && !BACK_TO_NOW.test(sentence);

  const isToldRewind = TOLD_REWIND.test(sentence) || NARRATOR_REWIND.test(sentence);

  const isPastStory = STORY_SINCE_WHEN.test(sentence) && PAST_MARKER.test(sentence);
  const isStoryStart = STORY_START.test(sentence) || isPastStory;

  const signals = [isCountedLead, isStoryStart, isToldRewind];

  return signals.includes(true);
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
