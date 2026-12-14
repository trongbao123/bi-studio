import { UNICODE_FORM, type LifePromise } from "./life-promise";

/** Nhạc mở và hook video dài tối đa ngần này giây: teaser + câu nối phải đọc xong trong khoảng đó. */
export const LIFE_LEAD_MAX_SECONDS = 30;

/** Tốc độ đọc thật (ký tự/giây, gồm khoảng nghỉ): trung vị 13 video đã đăng (12,6–13,4 ký tự/giây, 14/12/2026). */
export const LIFE_READING_CHARS_PER_SECOND = 13;

/** Teaser + câu nối tối đa (ký tự) để đọc ≤ LIFE_LEAD_MAX_SECONDS. */
export const LIFE_LEAD_MAX_CHARS = LIFE_LEAD_MAX_SECONDS * LIFE_READING_CHARS_PER_SECOND;

/** Độ dài tối thiểu (ký tự) của câu nối (C3). */
export const LIFE_BRIDGE_MIN_CHARS = 40;

/** Độ dài tối thiểu (ký tự) của teaser — ~220 ký tự đọc chừng 15–16 giây. */
export const LIFE_TEASER_MIN_CHARS = 220;

/** Độ dài tối đa (ký tự) của teaser — ~450 ký tự đọc chừng 30 giây. */
export const LIFE_TEASER_MAX_CHARS = LIFE_LEAD_MAX_CHARS - LIFE_BRIDGE_MIN_CHARS;

/** Số ký tự đầu video (tức teaser) phải có thoại hoặc xung đột (C1). */
export const LIFE_HOOK_CHARS = 300;

/** Số ký tự đầu của THÂN truyện phải có biến cố (C2). */
export const LIFE_SECOND_EVENT_CHARS = 1300;

/** Số câu có từ biến cố tối thiểu trong đoạn đầu thân (C2). */
export const LIFE_SECOND_EVENT_MIN_HITS = 1;

/** Số lượt thoại tối thiểu trong đoạn đầu thân để coi là cảnh đối đầu đang diễn ra dù không có từ khoá xung đột (C2). */
export const LIFE_SECOND_EVENT_MIN_DIALOGUE_LINES = 4;

/** Độ dài tối đa (ký tự) của câu nối (C3). */
export const LIFE_BRIDGE_MAX_CHARS = LIFE_LEAD_MAX_CHARS - LIFE_TEASER_MIN_CHARS;

/** Độ dài cụm từ (số từ liên tiếp) dùng để đo teaser có trong thân (C4). */
export const LIFE_TEASER_SHINGLE = 3;

/** Tỉ lệ cụm từ của teaser phải có trong thân (C4). */
export const LIFE_TEASER_MIN_CONTAINMENT = 0.9;

/** Vị trí khớp đầu tiên của teaser trong thân tối thiểu, theo tỉ lệ độ dài thân (C4) — teaser là cao trào ở nửa sau, không phải đoạn mở đầu. */
export const LIFE_TEASER_MIN_POSITION = 0.25;

/** Số câu tối đa xét khi cắt teaser từ thân — teaser ≤ LIFE_TEASER_MAX_CHARS nên không cần nối thêm nhiều câu (giữ O(T) thay vì O(S·T)). */
const MAX_FIT_SENTENCES = 60;

/** Số từ của cửa sổ dò vị trí teaser trong thân. */
const POSITION_WINDOW_WORDS = 6;

/** Bước (số từ) giữa hai cửa sổ dò vị trí liên tiếp. */
const POSITION_STEP_WORDS = 3;

/** Số từ đầu của excerpt dùng để định vị trong thân khi cắt teaser. */
const EXCERPT_ANCHOR_WORDS = 6;

/** Tỉ lệ từ của excerpt phải khớp liên tiếp trong thân thì mới tin excerpt là trích nguyên văn. */
const EXCERPT_MIN_MATCH = 0.8;

/** Hệ số đổi tỉ lệ 0–1 sang phần trăm. */
const PERCENT = 100;

/** Từ khoá ngôi kể trong dòng "Người kể" của dàn ý. */
const NARRATOR_LINE = /^[\s\-•*]*người kể\s*:(.*)$/im;

/** Dấu hiệu ngôi thứ ba trong dòng "Người kể" (xét trước ngôi thứ nhất vì có thể ghi "không xưng tôi"). */
const THIRD_PERSON_HINT = /ngôi\s*(?:thứ\s*)?(?:ba|3)\b/u;

/** Dấu hiệu ngôi thứ nhất trong dòng "Người kể". */
const FIRST_PERSON_HINT = /xưng\s+tôi|ngôi\s*(?:thứ\s*)?(?:nhất|1|một)\b|\btôi\b/u;

/** Đoạn thoại: trong ngoặc kép hoặc dòng mở bằng gạch thoại. */
const DIALOGUE_PATTERN = /[“"][^”"\n]{2,}[”"]|(?:^|\n)\s*[–—-]\s*\S/u;

/** Mọi lượt thoại: trong ngoặc kép hoặc dòng mở bằng gạch thoại. */
const DIALOGUE_LINES_PATTERN = /[“"][^”"\n]{2,}[”"]|(?:^|\n)\s*[–—-]\s*\S/gu;

/** Ngăn cách các đoạn văn (một hoặc nhiều dòng trống). */
const PARAGRAPH_BREAK = /\n{2,}/;

/** Marker vô hình (U+2063) đứng đầu đoạn teaser — ranh giới bền, không phụ thuộc teaser còn nằm trong thân hay không. */
export const LIFE_TEASER_MARK = "\u2063";

/** Marker vô hình (U+2064) đứng đầu đoạn câu nối. */
export const LIFE_BRIDGE_MARK = "\u2064";

/** Mọi marker teaser/nối. */
const LIFE_MARKERS = /[\u2063\u2064]/g;

/** Ngăn cách giữa teaser, câu nối và thân khi ghép. */
const PARAGRAPH_JOINER = "\n\n";

/** Một câu (hoặc phần cuối không dấu) trong một dòng, kể cả dấu đóng ngoặc ngay sau dấu kết câu. */
const SENTENCE_PATTERN = /[^.!?…\n]*[.!?…]+["”']?|[^.!?…\n]+/gu;

/** Một từ (chữ/số liên tiếp). */
const WORD_PATTERN = /[\p{L}\p{N}]+/gu;

/** Ký tự không phải chữ/số/khoảng trắng. */
const NON_WORD_CHARS = /[^\p{L}\p{N}\s]/gu;

/** Từ chỉ ngôi "tôi". */
const FIRST_PERSON_WORD = "tôi";

/** Động từ/cụm xung đột tiếng Việt (chữ thường, NFC): thoại hoặc từ trong danh sách này ở 300 ký tự đầu video là có xung đột (C1, C2). */
export const LIFE_CONFLICT_TERMS: readonly string[] = [
  "quát", "tát", "bạt tai", "đuổi", "ném", "xé", "gào", "hét", "thét", "chửi", "mắng", "quỳ", "bắt quỳ", "ly hôn", "bỏ đi", "phản bội", "giật", "đập",
  "đánh đập", "lừa", "khóa cửa", "khoá cửa", "dọa", "đe dọa", "đe doạ", "cãi", "gằn giọng", "hất", "vứt", "văng", "tố cáo", "ngoại tình", "bỏ rơi",
  "ruồng bỏ", "tống", "cướp", "từ mặt", "đoạn tuyệt", "sỉ nhục", "xúc phạm", "vu oan", "vu khống", "bắt nạt", "ức hiếp", "chia tay", "nhốt", "trói",
  "cút", "câm miệng", "bán nhà", "đòi nợ", "đòi nhà", "đòi tiền", "tranh giành", "ép buộc", "bắt ép", "kiện", "hắt hủi", "bạc đãi", "giằng", "dằn mặt",
  "điên tiết", "nổi giận", "nghiến răng", "trừng mắt", "sầm mặt", "xua đuổi", "đuổi ra", "nói dối", "thú nhận", "van xin", "phàn nàn", "từ chối",
  "bỏ việc", "bảo lãnh", "mỉa mai", "phụ bạc", "nhẫn tâm", "cay nghiệt", "giấu giếm", "chê bai", "khinh bỉ", "khinh thường", "cấm cản", "ngăn cản", "xấu hổ vì",
];

/** Từ báo một biến cố/bước ngoặt (chữ thường, NFC): cùng LIFE_CONFLICT_TERMS tạo thành "có biến cố" ở đoạn đầu thân (C2). */
export const LIFE_TURN_TERMS: readonly string[] = [
  "bỗng", "đột nhiên", "bất ngờ", "phát hiện", "nhận ra", "tin nhắn", "cuộc gọi", "tờ giấy", "đơn ly hôn", "thì ra", "hóa ra", "hoá ra", "vỡ lẽ",
  "chết lặng", "sững sờ", "sững người", "gõ cửa", "bức thư", "lá thư", "giấy xét nghiệm", "kết quả xét nghiệm", "ngã quỵ",
  "bật khóc", "run bần bật", "đứng hình", "chợt", "bàng hoàng", "bị lộ", "điện thoại reo", "điện thoại rung", "tái mặt", "tái đi", "khựng lại", "nhắn tin", "đám tang", "qua đời",
  "chôn cất", "đọc đi đọc lại", "kiến nghị", "tờ kiến nghị", "tắt máy", "cúp máy", "gỡ xuống", "dọn quán", "nhập viện", "chạy thận", "mất vì",
];

/** Cụm chỉ mốc thời gian của câu nối (C3) — phải là CỤM, không phải từ đơn đa nghĩa như "hồi", "sáng", "ngày", "năm". */
export const LIFE_BRIDGE_TIME_TERMS: readonly string[] = [
  "năm đó", "năm ấy", "năm xưa", "năm trước", "tháng trước", "mười năm", "chục năm", "hai mươi năm", "ba mươi năm", "mấy năm", "nhiều năm", "bao năm",
  "cái đêm", "đêm ấy", "đêm đó", "hôm ấy", "hôm đó", "buổi chiều ấy", "buổi tối ấy", "ngày ấy", "ngày đó", "ngày xưa", "từ ngày", "từ cái", "hồi đó",
  "hồi ấy", "hồi còn", "trước đó", "lúc ấy", "thuở", "trước khi",
];

/** Cụm nhân quả/dẫn ngược về đầu truyện trong câu nối (C3). */
export const LIFE_BRIDGE_CAUSE_TERMS: readonly string[] = ["để hiểu", "vì sao", "tại sao", "bắt đầu từ", "kể lại", "quay lại", "quay về", "từ đầu"];

/** Từ nối/hư từ bỏ qua khi tìm từ chung giữa câu nối và đầu thân. */
const BRIDGE_STOP_WORDS: ReadonlySet<string> = new Set([
  "tôi", "có", "của", "và", "là", "một", "những", "được", "không", "cho", "với", "này", "đó", "ấy", "như", "cũng", "rồi", "thì", "mà", "lại", "đã", "đi", "ra", "vào",
  "khi", "để", "từ", "trong", "nhưng", "phải", "sau", "trước", "mọi", "gì", "cả", "thôi", "chẳng", "vẫn", "còn", "nên", "vì", "sao", "hôm", "giữa", "lên", "xuống",
]);

/** Số từ ngắn nhất (ký tự) tính là từ nội dung khi so câu nối với đầu thân. */
const BRIDGE_CONTENT_WORD_CHARS = 3;

/** Mọi từ báo biến cố ở đoạn đầu thân (C2): xung đột và bước ngoặt. */
const EVENT_TERMS: readonly string[] = [...LIFE_CONFLICT_TERMS, ...LIFE_TURN_TERMS];

/** Mọi từ chấp nhận làm mốc của câu nối (C3): thời gian và nhân quả. */
const BRIDGE_ANCHOR_TERMS: readonly string[] = [...LIFE_BRIDGE_TIME_TERMS, ...LIFE_BRIDGE_CAUSE_TERMS];

/** Ba phần đầu của content khi tách: teaser, câu nối, thân. */
export type LifeTeaserParts = {
  /** Đoạn teaser; null khi content không có teaser. */
  teaser: string | null;
  /** Câu nối từ teaser về đầu truyện; null khi không có. */
  bridge: string | null;
  /** Thân truyện (toàn bộ content nếu không có teaser). */
  body: string;
};

/** Đầu vào kiểm tra teaser trên content đã ghép. */
export type LifeTeaserCheckInput = {
  /** Content đã ghép `teaser + câu nối + thân`. */
  content: string;
  /** Lời hứa khoá của truyện (chỉ cần các vai vế). */
  promise: Pick<LifePromise, "roles">;
  /** Ngôi kể: true = "tôi", false = ngôi thứ ba, null = chưa rõ (bỏ qua kiểm ngôi). */
  narratorFirstPerson: boolean | null;
};

/** Chữ thường, bỏ dấu câu, một khoảng trắng giữa các từ (giữ dấu tiếng Việt). */
export function normalizeText(text: string): string {
  const lowered = text.normalize(UNICODE_FORM).toLowerCase();
  const letters = lowered.replace(NON_WORD_CHARS, " ");
  const collapsed = letters.replace(/\s+/g, " ").trim();

  return collapsed;
}

/** Các từ của văn bản đã chuẩn hoá. */
function normalizedWords(text: string): string[] {
  const words = normalizeText(text).split(" ").filter(Boolean);

  return words;
}

/** Tập cụm `n` từ liên tiếp của văn bản đã chuẩn hoá. */
export function wordNgrams(text: string, n: number): Set<string> {
  const words = normalizedWords(text);
  const grams = new Set<string>();
  for (let start = 0; start + n <= words.length; start++) {
    const gram = words.slice(start, start + n).join(" ");
    grams.add(gram);
  }

  return grams;
}

/** Văn bản (đã chuẩn hoá) có chứa nguyên cụm `term` theo ranh giới từ. */
function containsTerm(normalizedText: string, term: string): boolean {
  const padded = ` ${normalizedText} `;
  const paddedTerm = ` ${normalizeText(term)} `;

  return padded.includes(paddedTerm);
}

/** Số cụm trong `terms` xuất hiện trong văn bản. */
function termHits(text: string, terms: readonly string[]): number {
  const normalized = normalizeText(text);
  const hits = terms.filter((term) => containsTerm(normalized, term));

  return hits.length;
}

/** Ngôi kể từ dòng "Người kể" của dàn ý: true = ngôi "tôi", false = ngôi thứ ba, null = dàn ý không nói rõ. */
export function lifeNarratorFirstPerson(outline: string): boolean | null {
  const narratorLine = outline.normalize(UNICODE_FORM).match(NARRATOR_LINE)?.[1]?.toLowerCase();
  if (!narratorLine) {
    return null;
  }

  if (THIRD_PERSON_HINT.test(narratorLine)) {
    return false;
  }

  const isFirstPerson = FIRST_PERSON_HINT.test(narratorLine);

  return isFirstPerson ? true : null;
}

/** C1 — `LIFE_HOOK_CHARS` ký tự đầu video có thoại hoặc từ xung đột; rỗng = đạt. */
export function hookIssues(head: string): string[] {
  const opening = head.slice(0, LIFE_HOOK_CHARS);
  const hasDialogue = DIALOGUE_PATTERN.test(opening);
  const hasConflict = termHits(opening, LIFE_CONFLICT_TERMS) > 0;
  if (hasDialogue || hasConflict) {
    return [];
  }

  const missing = `${LIFE_HOOK_CHARS} ký tự đầu video chưa có thoại hay hành động xung đột — teaser phải là đoạn căng nhất, vào thẳng cảnh.`;

  return [missing];
}

/** Các câu của văn bản (kể cả phần cuối không có dấu kết câu). */
function sentencesOf(text: string): string[] {
  const sentences = [...text.matchAll(SENTENCE_PATTERN)].map((match) => match[0].trim());
  const nonEmpty = sentences.filter(Boolean);

  return nonEmpty;
}

/** C2 — trong `LIFE_SECOND_EVENT_CHARS` ký tự đầu thân có ít nhất `LIFE_SECOND_EVENT_MIN_HITS` câu mang biến cố; rỗng = đạt. */
export function bodyEventIssues(body: string): string[] {
  const opening = body.slice(0, LIFE_SECOND_EVENT_CHARS);
  const eventSentences = sentencesOf(opening).filter((sentence) => termHits(sentence, EVENT_TERMS) > 0);
  const dialogueLines = opening.match(DIALOGUE_LINES_PATTERN)?.length ?? 0;
  const hasEvent = eventSentences.length >= LIFE_SECOND_EVENT_MIN_HITS;
  const hasExchange = dialogueLines >= LIFE_SECOND_EVENT_MIN_DIALOGUE_LINES;
  if (hasEvent || hasExchange) {
    return [];
  }

  const missing = `${LIFE_SECOND_EVENT_CHARS} ký tự đầu thân truyện chưa có biến cố (xung đột, phát hiện, bước ngoặt) — mở đầu đang chỉ tả cảnh/bối cảnh.`;

  return [missing];
}

/** Câu nối xưng "tôi" nhưng truyện kể ngôi thứ ba. */
const STRAY_FIRST_PERSON_ISSUE = 'Câu nối lệch ngôi kể: truyện kể ngôi thứ ba nên câu nối không được xưng "tôi".';

/** Câu nối thiếu "tôi" nhưng truyện kể ngôi "tôi". */
const MISSING_FIRST_PERSON_ISSUE = 'Câu nối lệch ngôi kể: truyện kể ngôi "tôi" nên câu nối phải có "tôi".';

/** Lỗi lệch ngôi giữa câu nối và ngôi kể của dàn ý; rỗng = khớp hoặc chưa rõ ngôi. */
function narratorMismatchIssues(bridge: string, narratorFirstPerson: boolean | null): string[] {
  const saysFirstPerson = containsTerm(normalizeText(bridge), FIRST_PERSON_WORD);
  const isMismatch = narratorFirstPerson !== null && narratorFirstPerson !== saysFirstPerson;
  if (!isMismatch) {
    return [];
  }

  const issue = narratorFirstPerson ? MISSING_FIRST_PERSON_ISSUE : STRAY_FIRST_PERSON_ISSUE;

  return [issue];
}

/** Có từ nội dung chung giữa câu nối và đầu thân (nhân vật/địa điểm/mốc) không. */
function sharesContentWord(bridge: string, bodyOpening: string): boolean {
  const isContent = (word: string) => word.length >= BRIDGE_CONTENT_WORD_CHARS && !BRIDGE_STOP_WORDS.has(word);
  const openingContent = normalizedWords(bodyOpening).filter(isContent);
  const bridgeContent = normalizedWords(bridge).filter(isContent);
  const openingWords = new Set(openingContent);
  const isShared = bridgeContent.some((word) => openingWords.has(word));

  return isShared;
}

/** Câu nối có dẫn ngược rõ (để hiểu, kể lại, bắt đầu từ…) — đủ để quay về đầu truyện dù không chung từ. */
function hasBackReference(bridge: string): boolean {
  return termHits(bridge, LIFE_BRIDGE_CAUSE_TERMS) > 0;
}

/**
 * C3 — câu nối: độ dài, có mốc thời gian (cụm) hoặc nhân quả, không thoại, đúng ngôi kể; có `bodyOpening` (~300 ký tự đầu thân) thì còn phải quay về
 * đầu truyện: dẫn ngược rõ hoặc chung từ nội dung với đầu thân. Rỗng = đạt.
 */
export function bridgeIssues(bridge: string, narratorFirstPerson: boolean | null = null, bodyOpening: string | null = null): string[] {
  const text = bridge.trim();
  const issues: string[] = [];
  const isOutOfRange = text.length < LIFE_BRIDGE_MIN_CHARS || text.length > LIFE_BRIDGE_MAX_CHARS;
  if (isOutOfRange) {
    issues.push(`Câu nối dài ${text.length} ký tự (cần ${LIFE_BRIDGE_MIN_CHARS}–${LIFE_BRIDGE_MAX_CHARS} ký tự).`);
  }
  const hasAnchor = termHits(text, BRIDGE_ANCHOR_TERMS) > 0;
  if (!hasAnchor) {
    issues.push("Câu nối thiếu mốc thời gian hoặc nhân quả (cụm như 'mười năm trước', 'cái đêm', 'hôm ấy', 'để hiểu vì sao', 'kể lại từ'…) để người nghe biết đang quay về đầu truyện.");
  }
  const returnsToStart = bodyOpening === null || hasBackReference(text) || sharesContentWord(text, bodyOpening);
  if (hasAnchor && !returnsToStart) {
    issues.push("Câu nối chưa quay về đầu truyện: cần dẫn ngược rõ ('để hiểu vì sao…', 'kể lại từ…') hoặc nhắc lại nhân vật/địa điểm/mốc của đoạn mở đầu thân.");
  }
  if (DIALOGUE_PATTERN.test(text)) {
    issues.push("Câu nối là lời người kể, không chứa thoại.");
  }
  issues.push(...narratorMismatchIssues(text, narratorFirstPerson));

  return issues;
}

/** Vị trí (0–1) của teaser trong thân: lần khớp đầu tiên của một cửa sổ từ liên tiếp; null nếu không định vị được. */
function teaserPosition(teaser: string, body: string): number | null {
  const normalizedBody = ` ${normalizeText(body)} `;
  const teaserWords = normalizedWords(teaser);
  const windowStarts = Array.from({ length: Math.ceil(teaserWords.length / POSITION_STEP_WORDS) }, (_, step) => step * POSITION_STEP_WORDS);
  const foundAt = windowStarts
    .map((start) => normalizedBody.indexOf(` ${teaserWords.slice(start, start + POSITION_WINDOW_WORDS).join(" ")} `))
    .find((index) => index >= 0);
  if (foundAt === undefined) {
    return null;
  }

  const position = foundAt / normalizedBody.length;

  return position;
}

/** Tỉ lệ cụm từ của teaser có trong thân (0–1); teaser quá ngắn để tạo cụm thì 0. */
function teaserContainment(teaser: string, body: string): number {
  const teaserGrams = wordNgrams(teaser, LIFE_TEASER_SHINGLE);
  if (!teaserGrams.size) {
    return 0;
  }

  const bodyGrams = wordNgrams(body, LIFE_TEASER_SHINGLE);
  const shared = [...teaserGrams].filter((gram) => bodyGrams.has(gram));
  const containment = shared.length / teaserGrams.size;

  return containment;
}

/** Lỗi teaser "có thật trong thân": đủ tỉ lệ cụm từ khớp và nằm ở nửa sau (không phải đoạn mở đầu); rỗng = đạt. */
function teaserPresenceIssues(teaser: string, body: string): string[] {
  const containment = teaserContainment(teaser, body);
  if (containment < LIFE_TEASER_MIN_CONTAINMENT) {
    const percent = Math.round(containment * PERCENT);
    const required = LIFE_TEASER_MIN_CONTAINMENT * PERCENT;

    return [`Teaser không có trong thân truyện (chỉ ${percent}% cụm từ khớp, cần ≥${required}%) — phải trích nguyên văn một cảnh có thật.`];
  }

  const position = teaserPosition(teaser, body);
  const isTooEarly = position === null || position < LIFE_TEASER_MIN_POSITION;
  if (isTooEarly) {
    const percent = Math.round((position ?? 0) * PERCENT);
    const required = LIFE_TEASER_MIN_POSITION * PERCENT;

    return [`Teaser nằm ở ${percent}% đầu thân (cần ≥${required}%) — chọn cảnh cao trào ở nửa sau, không lấy đoạn mở đầu.`];
  }

  return [];
}

/** Teaser có nhắc ít nhất một từ vai vế của lời hứa (mẹ, chồng, dâu…); lời hứa không có vai nào thì không đòi. */
function teaserNamesPromiseRole(teaser: string, promise: Pick<LifePromise, "roles">): boolean {
  if (!promise.roles.length) {
    return true;
  }

  const roleWordLists = promise.roles.map((role) => role.split(" "));
  const roleWords = new Set(roleWordLists.flat());
  const teaserWords = normalizedWords(teaser);
  const namesRole = teaserWords.some((word) => roleWords.has(word));

  return namesRole;
}

/** C4 — teaser trích nguyên văn từ thân (cụm 3 từ ≥90%, nằm ≥25% thân) và nhắc vai vế của lời hứa; rỗng = đạt. */
export function teaserMatchIssues(teaser: string, body: string, promise: Pick<LifePromise, "roles">): string[] {
  const issues = teaserPresenceIssues(teaser, body);
  if (!teaserNamesPromiseRole(teaser, promise)) {
    issues.push(`Teaser không nhắc vai vế nào của lời hứa (${promise.roles.join(", ")}) — teaser phải đúng cặp quan hệ tiêu đề hứa.`);
  }

  return issues;
}

/** Ghép `teaser`, `câu nối` và `thân` thành content (mỗi phần một đoạn, ngăn bằng dòng trống). */
export function assembleLifeTeaser(teaser: string, bridge: string, body: string): string {
  const parts = [`${LIFE_TEASER_MARK}${teaser.trim()}`, `${LIFE_BRIDGE_MARK}${bridge.trim()}`, body.trim()];
  const content = parts.join(PARAGRAPH_JOINER);

  return content;
}

/** Đoạn đầu của văn bản và phần còn lại sau dòng trống đầu tiên. */
type ParagraphSplit = {
  /** Đoạn đầu (đã bỏ khoảng trắng hai đầu). */
  head: string;
  /** Phần còn lại sau dòng trống; rỗng nếu không có. */
  tail: string;
};

/** Tách đoạn đầu khỏi phần còn lại tại dòng trống đầu tiên; không có dòng trống thì toàn bộ là đoạn đầu. */
function takeParagraph(text: string): ParagraphSplit {
  const breakMatch = PARAGRAPH_BREAK.exec(text);
  if (!breakMatch) {
    return { head: text.trim(), tail: "" };
  }

  const tailStart = breakMatch.index + breakMatch[0].length;

  const head = text.slice(0, breakMatch.index).trim();
  const tail = text.slice(tailStart);

  return { head, tail };
}

/** Hai đoạn đầu của content (đã bỏ marker) và phần còn lại. */
type LeadParts = {
  /** Đoạn 1 — ứng viên teaser. */
  first: string;
  /** Đoạn 2 — ứng viên câu nối. */
  second: string;
  /** Phần còn lại — ứng viên thân. */
  rest: string;
  /** Hai đoạn đầu mang marker teaser/nối do bước teaser ghép. */
  isMarked: boolean;
};

/** Bỏ marker teaser/nối khỏi văn bản (TTS, phụ đề, so khớp không thấy marker). */
export function stripLifeMarkers(text: string): string {
  return text.replace(LIFE_MARKERS, "");
}

/** Hai đoạn đầu và phần còn lại của content. */
function leadParts(content: string): LeadParts {
  const firstPart = takeParagraph(content);
  const secondPart = takeParagraph(firstPart.tail);
  const isMarked = firstPart.head.startsWith(LIFE_TEASER_MARK) && secondPart.head.startsWith(LIFE_BRIDGE_MARK);

  return { first: stripLifeMarkers(firstPart.head), second: stripLifeMarkers(secondPart.head), rest: secondPart.tail.trim(), isMarked };
}

/** Độ dài đoạn có nằm trong khoảng của teaser. */
function isTeaserLength(text: string): boolean {
  const isLongEnough = text.length >= LIFE_TEASER_MIN_CHARS;

  return isLongEnough && text.length <= LIFE_TEASER_MAX_CHARS;
}

/**
 * Tách teaser + câu nối khỏi content. Hai đoạn đầu mang marker (LIFE_TEASER_MARK/LIFE_BRIDGE_MARK, do bước teaser ghép) là ranh giới bền: nhận ra kể cả
 * khi Critic sửa thân làm teaser không còn trong thân. Không marker (nhập tay, dữ liệu cũ) thì tự xác minh: đoạn 2 qua C3 và teaser có thật trong phần còn lại (C4).
 * Không khớp thì `teaser`/`bridge` null và `body` là nguyên content — truyện cũ hoặc đoạn mở đầu thường không bị nhận nhầm.
 */
export function splitLifeTeaser(content: string): LifeTeaserParts {
  const lead = leadParts(content);
  const hasThreeParts = Boolean(lead.second) && Boolean(lead.rest);
  const isVerified = lead.isMarked || (!bridgeIssues(lead.second).length && !teaserPresenceIssues(lead.first, lead.rest).length);
  const isLead = hasThreeParts && isTeaserLength(lead.first) && isVerified;
  if (!isLead) {
    return { teaser: null, bridge: null, body: content };
  }

  return { teaser: lead.first, bridge: lead.second, body: lead.rest };
}

/**
 * Thân truyện khi content có teaser + câu nối ở đầu, nhận diện LỎNG (đoạn 1 đủ độ dài teaser, đoạn 2 qua C3) mà không đòi teaser có trong phần còn lại —
 * dùng cho content đã bị cắt (đoạn đầu nạp từ DB không còn cảnh teaser lấy ở nửa sau). Không có teaser thì trả nguyên content.
 */
export function bodyWithoutLeadTeaser(content: string): string {
  const lead = leadParts(content);
  const hasLead = isTeaserLength(lead.first) && Boolean(lead.second) && Boolean(lead.rest);
  const isLead = hasLead && (lead.isMarked || !bridgeIssues(lead.second).length);

  return isLead ? lead.rest : content;
}

/** C1–C4 trên content đã ghép: rỗng = đạt; mỗi tiêu chí trượt thêm một lỗi cụ thể để lượt thử lại sửa đúng chỗ. */
export function lifeTeaserIssues(check: LifeTeaserCheckInput): string[] {
  const lead = leadParts(check.content);
  if (!isTeaserLength(lead.first)) {
    return [`Đoạn đầu dài ${lead.first.length} ký tự — chưa có teaser (cần ${LIFE_TEASER_MIN_CHARS}–${LIFE_TEASER_MAX_CHARS} ký tự) rồi tới câu nối.`];
  }

  const leadChars = lead.first.length + lead.second.length;
  const lengthIssues = leadChars > LIFE_LEAD_MAX_CHARS ? [`Teaser + câu nối dài ${leadChars} ký tự (~${Math.round(leadChars / LIFE_READING_CHARS_PER_SECOND)} giây), vượt ${LIFE_LEAD_MAX_CHARS} ký tự (${LIFE_LEAD_MAX_SECONDS} giây) — rút ngắn.`] : [];
  const issues = [
    ...lengthIssues,
    ...hookIssues(lead.first),
    ...bodyEventIssues(lead.rest),
    ...bridgeIssues(lead.second, check.narratorFirstPerson, lead.rest.slice(0, LIFE_HOOK_CHARS)),
    ...teaserMatchIssues(lead.first, lead.rest, check.promise),
  ];

  return issues;
}

/** Một đoạn [start, end) của văn bản gốc, tính bằng ký tự. */
type CharSpan = {
  /** Vị trí ký tự đầu. */
  start: number;
  /** Vị trí ký tự ngay sau đoạn. */
  end: number;
};

/** Một từ (chữ thường) của văn bản gốc kèm vị trí ký tự. */
type WordSpan = CharSpan & {
  /** Từ viết thường. */
  word: string;
};

/** Các từ (chữ thường) của văn bản kèm vị trí ký tự trong chính văn bản đó. */
function wordSpans(text: string): WordSpan[] {
  const spans = [...text.matchAll(WORD_PATTERN)].map((match) => ({ word: match[0].toLowerCase(), start: match.index, end: match.index + match[0].length }));

  return spans;
}

/** Đoạn ký tự của một lần khớp, đã bỏ khoảng trắng đầu/cuối. */
function trimmedSpan(match: RegExpMatchArray): CharSpan {
  const leading = match[0].length - match[0].trimStart().length;
  const start = (match.index ?? 0) + leading;

  return { start, end: start + match[0].trim().length };
}

/** Các câu của văn bản kèm vị trí ký tự (bỏ khoảng trắng đầu/cuối câu và câu rỗng). */
function sentenceSpans(text: string): CharSpan[] {
  const spans = [...text.matchAll(SENTENCE_PATTERN)].map(trimmedSpan);
  const nonEmpty = spans.filter((span) => span.end > span.start);

  return nonEmpty;
}

/** Số từ liên tiếp của thân tính từ `index` khớp với đầu `excerptWords`. */
function matchedRunLength(bodyWords: readonly WordSpan[], excerptWords: readonly string[], index: number): number {
  let run = 0;
  const isSameWord = (offset: number) => offset < excerptWords.length && index + offset < bodyWords.length && bodyWords[index + offset].word === excerptWords[offset];
  while (isSameWord(run)) {
    run++;
  }

  return run;
}

/** Chỗ excerpt khớp liền mạch dài nhất trong thân: vị trí từ đầu và số từ khớp. */
type ExcerptMatch = {
  /** Chỉ số từ trong thân nơi khớp bắt đầu. */
  index: number;
  /** Số từ liên tiếp khớp. */
  run: number;
};

/** Chỗ khớp dài nhất của excerpt trong thân (neo bằng vài từ đầu); null nếu không neo được. */
function bestExcerptMatch(bodyWords: readonly WordSpan[], excerptWords: readonly string[]): ExcerptMatch | null {
  const anchorLength = Math.min(EXCERPT_ANCHOR_WORDS, excerptWords.length);
  const matches = bodyWords.map((_, index) => ({ index, run: matchedRunLength(bodyWords, excerptWords, index) }));
  const anchored = matches.filter((match) => match.run >= anchorLength);
  const longest = anchored.reduce<ExcerptMatch | null>((best, match) => (best && best.run >= match.run ? best : match), null);

  return longest;
}

/** Khoảng câu theo chỉ số (gồm cả hai đầu). */
type SentenceRange = {
  /** Chỉ số câu đầu. */
  first: number;
  /** Chỉ số câu cuối. */
  last: number;
};

/** Văn bản của các câu từ `first` tới `last` (gộp khoảng trắng, nối bằng một dấu cách). */
function joinSentences(text: string, spans: readonly CharSpan[], range: SentenceRange): string {
  const pieces = spans.slice(range.first, range.last + 1).map((span) => text.slice(span.start, span.end).replace(/\s+/g, " "));

  return pieces.join(" ");
}

/** Đầu vào ghép các câu trọn vẹn quanh đoạn trích thành teaser. */
type FitTeaserInput = {
  /** Thân truyện (đã chuẩn hoá Unicode). */
  text: string;
  /** Các câu của thân kèm vị trí. */
  spans: readonly CharSpan[];
  /** Đoạn ký tự của thân mà excerpt khớp. */
  matched: CharSpan;
};

/** Câu trọn vẹn của thân phủ đoạn khớp, rồi cắt bớt câu cuối nếu quá dài hoặc nới thêm câu kế nếu quá ngắn; null nếu không vừa độ dài teaser. */
function fitTeaserSentences(fit: FitTeaserInput): string | null {
  const first = fit.spans.findIndex((span) => span.end > fit.matched.start);
  const lastCovering = fit.spans.findIndex((span) => span.end >= fit.matched.end);

  if (first < 0) {
    return null;
  }

  const lastIndex = lastCovering < 0 ? fit.spans.length - 1 : lastCovering;
  const joinedUpTo = (last: number) => joinSentences(fit.text, fit.spans, { first, last }).length;
  const coveringSentences = lastIndex - first + 1;
  const windowSentences = Math.max(coveringSentences, MAX_FIT_SENTENCES);
  const sentenceCount = Math.min(fit.spans.length - first, windowSentences);
  const lengths = Array.from({ length: sentenceCount }, (_, offset) => joinedUpTo(first + offset));
  const fitsMax = (last: number) => lengths[last - first] <= LIFE_TEASER_MAX_CHARS;
  const coveringCount = lastIndex - first + 1;
  const coveringLasts = Array.from({ length: coveringCount }, (_, offset) => lastIndex - offset);
  const trimmed = coveringLasts.find(fitsMax) ?? first;
  const extensionCount = first + sentenceCount - trimmed;
  const extensionLasts = Array.from({ length: extensionCount }, (_, offset) => trimmed + offset);
  const extendable = extensionLasts.filter(fitsMax);
  const reachesMin = extendable.find((last) => lengths[last - first] >= LIFE_TEASER_MIN_CHARS);
  const last = reachesMin ?? trimmed;
  const teaser = joinSentences(fit.text, fit.spans, { first, last });

  return isTeaserLength(teaser) ? teaser : null;
}

/**
 * Cắt teaser từ THÂN truyện theo đoạn trích `excerpt` do AI chọn: tìm excerpt trong thân (so khớp chuẩn hoá, bỏ lệch dấu câu/khoảng trắng/kiểu ngoặc)
 * rồi lấy các câu trọn vẹn của thân tại đó, ≤ LIFE_TEASER_MAX_CHARS. null nếu excerpt không có trong thân hoặc không cắt được đoạn đủ độ dài.
 */
export function extractTeaserFromBody(body: string, excerpt: string): string | null {
  const text = body.normalize(UNICODE_FORM);
  const excerptWords = wordSpans(excerpt.normalize(UNICODE_FORM)).map((span) => span.word);
  const bodyWords = wordSpans(text);
  const match = excerptWords.length ? bestExcerptMatch(bodyWords, excerptWords) : null;
  const minRun = Math.ceil(excerptWords.length * EXCERPT_MIN_MATCH);
  if (!match || match.run < minRun) {
    return null;
  }

  const matched = { start: bodyWords[match.index].start, end: bodyWords[match.index + match.run - 1].end };
  const spans = sentenceSpans(text);

  return fitTeaserSentences({ text, spans, matched });
}
