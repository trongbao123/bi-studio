// Thể loại "Lịch sử" (kênh Sử Ký Kể Chuyện, khoá lich-su): mỗi chương là MỘT video tài liệu ~1 tiếng 30 về một sự kiện/nhân vật,
// viết CHỈ từ hồ sơ tư liệu (Wikipedia vi + en) — không hư cấu. Mọi nhánh "nếu là lịch sử" trong luồng viết đọc từ file này.
import type { OpeningCheck } from "./editor";
import type { Chapter, Series } from "@/db/schema";
import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";
import { promptList, promptText } from "@/lib/prompts/store";

export const HISTORY_GENRE = "Lịch sử";
/** Bộ truyện thuộc thể loại lịch sử (so theo `series.genre`). */
export const isHistoryStory = (s: Pick<Series, "genre"> | null | undefined) => s?.genre === HISTORY_GENRE;

/**
 * ~1 tiếng 30 ở nhịp tài liệu (~170 từ/phút). Chủ kênh 1/12/2026: "phim lịch sử bánh cuốn phải 1h30" — bản 7.500 từ ra 25 phút.
 */
export const HISTORY_TARGET_WORDS = 15500;
/** Phút nghe ước tính (~170 từ/phút) — để ghi vào prompt. */
export const historyMinutes = (words: number) => Math.round(words / 170 / 5) * 5;
/** Mỗi lượt AI viết ~1 hồi — lượt dài hơn AI hay tóm tắt, bỏ mốc. */
export const HISTORY_PART_WORDS = 2500;

/** Một đề tài: `wiki` là tiêu đề bài Wikipedia tiếng Anh (bài tiếng Việt lấy qua langlink). */
export type HistoryTopic = { title: string; wiki: string; angle: string };

/**
 * 20 đề tài khởi đầu (21/11/2026): trộn Việt Nam cổ – trung đại và thế giới, ưu tiên đề tài nhiều tranh/ảnh/bản đồ trên Commons.
 * Thứ tự theo độ dày hồ sơ Wikipedia đã đo (vi+en): video đầu kênh dùng đề tài nhiều tư liệu; Bạch Đằng 938 chỉ ~12k ký tự nên để sau.
 * `angle` chỉ gợi khoảnh khắc mở đầu và câu hỏi trung tâm — chi tiết cụ thể phải lấy từ hồ sơ, không từ đây.
 */
export const HISTORY_PILOT: HistoryTopic[] = [
  { title: "Quang Trung Đại Phá Quân Thanh: Mùa Xuân Năm 1789", wiki: "Battle of Ngọc Hồi-Đống Đa", angle: "Mở ở những ngày Tết khi đại quân tiến ra Bắc. Câu hỏi: làm sao một cuộc hành quân thần tốc đổi cục diện chỉ trong vài ngày?" },
  { title: "Ngày Cuối Cùng Của Constantinople", wiki: "Fall of Constantinople", angle: "Mở ở những giờ cuối trước khi tường thành thất thủ. Câu hỏi: vì sao một đế chế nghìn năm sụp đổ trong một buổi sáng?" },
  { title: "Khởi Nghĩa Lam Sơn: Mười Năm Nếm Mật Nằm Gai", wiki: "Lam Sơn uprising", angle: "Mở ở thời khắc khó khăn nhất của nghĩa quân. Câu hỏi: làm sao từ vùng núi Lam Sơn, Lê Lợi đi tới ngày giành lại đất nước?" },
  { title: "Waterloo: Ngày Napoleon Mất Tất Cả", wiki: "Battle of Waterloo", angle: "Mở ở buổi chiều quyết định trên chiến trường Waterloo. Câu hỏi: điều gì đã kết thúc sự nghiệp của Napoleon chỉ trong một ngày?" },
  { title: "Bạch Đằng Lần Nữa: Trận Đánh Năm 1288", wiki: "Battle of Bạch Đằng (1288)", angle: "Mở ở lúc đoàn thuyền đối phương rút qua cửa sông. Câu hỏi: người Đại Việt đã lặp lại bài học cũ ra sao trước đội quân mạnh nhất thời ấy?" },
  { title: "Titanic: Hai Tiếng Bốn Mươi Phút Cuối Cùng", wiki: "Sinking of the Titanic", angle: "Mở ở lúc con tàu va phải tảng băng. Câu hỏi: vì sao con tàu được gọi là không thể chìm lại chìm, và vì sao nhiều người không được cứu?" },
  { title: "Hai Bà Trưng: Cuộc Khởi Nghĩa Làm Rung Chuyển Phương Nam", wiki: "Trưng sisters", angle: "Mở ở lúc cuộc khởi nghĩa bùng lên. Câu hỏi: hai người phụ nữ đã đứng lên thế nào, và sử sách ghi lại những gì về họ?" },
  { title: "Tsushima: Hạm Đội Đi Nửa Vòng Trái Đất Để Chìm", wiki: "Battle of Tsushima", angle: "Mở ở lúc hai hạm đội nhìn thấy nhau ở eo biển Tsushima. Câu hỏi: vì sao chuyến hải trình dài nhất lại kết thúc trong một trận?" },
  { title: "Phòng Tuyến Sông Như Nguyệt Của Lý Thường Kiệt", wiki: "Battle of Như Nguyệt River (1077)", angle: "Mở ở phòng tuyến bên sông trước đợt tấn công lớn. Câu hỏi: nhà Lý đã giữ vững phòng tuyến ra sao, và sử sách chép gì về bài thơ gắn với trận này?" },
  { title: "Thermopylae: Con Đèo Hẹp Chặn Một Đế Chế", wiki: "Battle of Thermopylae", angle: "Mở ở ngày cuối cùng tại đèo Thermopylae. Câu hỏi: vì sao một đội quân nhỏ được nhớ mãi dù thua trận?" },
  { title: "Trận Bạch Đằng Năm 938: Những Cọc Gỗ Dưới Lòng Sông", wiki: "Battle of Bạch Đằng (938)", angle: "Mở ở khoảnh khắc nước triều rút trên sông Bạch Đằng. Câu hỏi: vì sao trận này khép lại hơn một nghìn năm Bắc thuộc?" },
  { title: "Xích Bích: Trận Hỏa Công Chia Ba Thiên Hạ", wiki: "Battle of Red Cliffs", angle: "Mở ở đêm lửa bốc trên sông Trường Giang. Câu hỏi: sử thật khác Tam Quốc diễn nghĩa ở những điểm nào?" },
  { title: "Cảng Lữ Thuận: Cuộc Vây Hãm Làm Thay Đổi Châu Á", wiki: "Siege of Port Arthur", angle: "Mở ở một đợt tấn công lên các pháo đài quanh cảng. Câu hỏi: vì sao cảng biển không đóng băng này đáng để hai đế quốc đổ máu?" },
  { title: "Hannibal Vượt Dãy Alps", wiki: "Hannibal's crossing of the Alps", angle: "Mở ở đoàn quân và những con voi giữa đèo núi tuyết. Câu hỏi: vì sao Hannibal chọn con đường tưởng như không thể đi?" },
  { title: "Ngày 15 Tháng 3: Cái Chết Của Julius Caesar", wiki: "Assassination of Julius Caesar", angle: "Mở ở buổi sáng Caesar tới cuộc họp của Viện Nguyên lão. Câu hỏi: vì sao những người thân cận nhất lại ra tay?" },
  { title: "Napoleon Ở Nước Nga: Đại Quân Biến Mất Trong Tuyết", wiki: "French invasion of Russia", angle: "Mở ở cảnh Moskva bốc cháy. Câu hỏi: đội quân lớn nhất châu Âu khi ấy đã tan rã thế nào?" },
  { title: "Hastings 1066: Ngày Nước Anh Đổi Chủ", wiki: "Battle of Hastings", angle: "Mở ở ngọn đồi nơi hai đạo quân đối mặt. Câu hỏi: một trận đánh trong một ngày đã đổi vận mệnh nước Anh ra sao?" },
  { title: "Tần Thủy Hoàng Thống Nhất Sáu Nước", wiki: "Qin's wars of unification", angle: "Mở ở lúc nước cuối cùng đầu hàng. Câu hỏi: nước Tần đã nuốt từng nước một như thế nào?" },
  { title: "Gaugamela: Alexander Đối Đầu Đế Chế Ba Tư", wiki: "Battle of Gaugamela", angle: "Mở ở buổi sáng hai đạo quân dàn trận trên đồng bằng. Câu hỏi: vì sao đạo quân ít hơn lại thắng?" },
  { title: "Thành Cát Tư Hãn: Từ Đứa Trẻ Bị Bỏ Rơi Đến Đế Chế Lớn Nhất", wiki: "Genghis Khan", angle: "Mở ở tuổi thơ khốn khó của Temüjin. Câu hỏi: làm sao một người như thế dựng nên đế chế liền một dải lớn nhất lịch sử?" },
];

/** Phần mở đầu hồ sơ đưa vào bối cảnh ảnh — đủ để nói rõ ai đánh ai, thời nào, ở đâu. */
const SETTING_LEAD_CHARS = 500;
export type HistorySettingInput = { title: string; outline: string; dossierLead?: string };
/** Bối cảnh của đề tài cho AI vẽ: tiêu đề chương + góc kể trong dàn ý + đoạn mở đầu hồ sơ (siêu dữ liệu, không phải chữ AI tự nghĩ). */
export function historySetting({ title, outline, dossierLead }: HistorySettingInput): string {
  const angle = outline.split("\n").find((l) => l.trim() && !l.trim().startsWith(WIKI_LINE))?.trim();
  const lead = dossierLead?.replace(/\s+/g, " ").trim().slice(0, SETTING_LEAD_CHARS);
  return [title, angle, lead && `Background: ${lead}`].filter(Boolean).join(". ");
}

const WIKI_LINE = "Wikipedia: ";
/** Số ký tự đầu của bible đưa vào prompt đề xuất đề tài. */
const OUTLINE_BIBLE_CHARS = 1500;
/** Dòng thay danh sách đề tài đã có khi chưa có đề tài nào. */
const NO_PREVIOUS_TOPICS = "(chưa có)";
/** Dàn ý lưu vào `chapters.outline`: góc kể + dòng `Wikipedia: <tiêu đề tiếng Anh>` để bước gom hồ sơ biết bài nào. */
export const topicOutline = (t: HistoryTopic) => `${t.angle}\n${WIKI_LINE}${t.wiki}`;
/** Tiêu đề bài Wikipedia tiếng Anh ghi trong dàn ý; không có thì null. */
export function wikiTitleOf(outline: string): string | null {
  // AI hay ghi dàn ý dạng gạch đầu dòng ("- Wikipedia: X") — bỏ gạch/khoảng trắng đầu dòng trước khi so.
  const line = outline
    .split("\n")
    .map((l) => l.replace(/^[\s\-•*]+/, "").trim())
    .find((l) => l.startsWith(WIKI_LINE));
  return line ? line.slice(WIKI_LINE.length).trim() || null : null;
}

/**
 * Chủ kênh 21/11/2026: "cái gì nhạy cảm quá thì né". Từ khoá tiếng Việt so trên chuỗi CÒN DẤU — bỏ dấu thì "đại loạn" thành
 * "dai loan" (Đài Loan), "biến động" thành "bien dong" (Biển Đông). Từ khoá ASCII so theo ranh giới từ.
 */
function hasSensitiveKeyword(lower: string): boolean {
  const keywords = promptList(StoryPromptKey.HistorySensitiveKeywords);

  return keywords.some((k) => lower.includes(k));
}

/** Mẫu khớp từ khoá ASCII theo ranh giới từ, dựng từ danh sách trong kho prompt. */
function sensitiveAsciiPattern(): RegExp {
  const words = promptList(StoryPromptKey.HistorySensitiveAscii).join("|");

  return new RegExp(`\\b(${words})\\b`, "i");
}
/** Mốc bắt đầu vùng nhạy cảm: chiến tranh/chính trị hiện đại. */
const SENSITIVE_FROM_YEAR = 1945;
/**
 * Số 4 chữ số được coi là NĂM khi đứng sau "năm/year" hoặc không có chữ theo sau ("Điện Biên Phủ 1954", "(1968)");
 * "2000 kỵ binh" là số lượng, không phải năm.
 */
const YEAR_PATTERN = /(?:\b(?:năm|year)\s+(\d{4})\b)|(?:\b(\d{4})\b(?!\s*\p{L}))/giu;

/** Đề tài chạm vùng nhạy cảm chính trị (năm ≥ 1945 hoặc từ khoá cấm) — bị loại trước khi lưu. */
export function isSensitiveTopic(text: string): boolean {
  const lower = text.normalize("NFC").toLowerCase();
  const thisYear = new Date().getFullYear();
  const modernYear = [...lower.matchAll(YEAR_PATTERN)].some((m) => {
    const year = Number(m[1] ?? m[2]);
    return year >= SENSITIVE_FROM_YEAR && year <= thisYear;
  });

  return modernYear || hasSensitiveKeyword(lower) || sensitiveAsciiPattern().test(lower);
}

/** Kịch bản đã viết tới lượt kết (đủ ~85% độ dài): lượt sau chỉ cần soát + chốt, không viết tiếp đè sau đoạn kết. */
export const historyScriptComplete = (words: number, target = HISTORY_TARGET_WORDS) => words >= target * 0.85;

/** Dấu nối các luật khi ghép thành danh sách gạch đầu dòng trong prompt. */
const RULE_SEPARATOR = "\n- ";

/** Giọng người dẫn kênh lịch sử (đọc từ kho prompt). */
export function historyStyle(): string {
  return promptText(StoryPromptKey.HistoryStyle);
}

/** Tiền đề bộ lịch sử (đọc từ kho prompt). */
export function historyPremise(): string {
  return promptText(StoryPromptKey.HistoryPremise);
}

/** Story bible kênh lịch sử (đọc từ kho prompt). */
export function historyBible(): string {
  return promptText(StoryPromptKey.HistoryBible);
}

/** Luật 300 từ đầu kịch bản lịch sử (đọc từ kho prompt); biên tập viên AI chấm sau lượt viết đầu. */
export function historyOpeningRules(): string[] {
  return promptList(StoryPromptKey.HistoryOpeningRules);
}

/** Biên tập viên AI cho lịch sử: chấm 300 từ đầu theo `historyOpeningRules`. */
export function historyOpeningCheck(): OpeningCheck {
  const editorRole = promptText(StoryPromptKey.HistoryEditorRole);

  return { rules: historyOpeningRules(), editor: editorRole };
}

/** Ba hồi của kịch bản ~1 tiếng 30 (hồi 2 dài nhất, viết qua nhiều lượt), đọc từ kho prompt. */
export function historyActs(): string[] {
  return promptList(StoryPromptKey.HistoryActs);
}

/** System prompt người viết kịch bản lịch sử (giọng của bộ ghép thêm ở prompt). */
export function historyWriterSystem() {
  const noFictionRules = promptList(StoryPromptKey.HistoryNoFictionRules).join(RULE_SEPARATOR);
  const exemplar = promptText(StoryPromptKey.HistoryExemplar);
  const writerText = promptText(StoryPromptKey.HistoryWriterSystem, { no_fiction_rules: noFictionRules, exemplar });

  return writerText;
}

/** Prompt lượt đầu: đề tài + hồ sơ tư liệu; lượt đầu chỉ viết HỒI 1. */
export function historyChapterPrompt(s: Series, chapter: Chapter, dossierText: string) {
  const { title, outline } = chapter;
  const dossier = dossierText;
  const words = s.targetWords;
  const minutes = historyMinutes(s.targetWords);
  const acts = historyActs().map((a) => `- ${a}`).join("\n");
  const partWords = HISTORY_PART_WORDS;
  const writer = historyWriterSystem();
  const style = s.style || historyStyle();
  const system = chapterSystemText({ writer, style });
  const chapterText = promptText(StoryPromptKey.HistoryChapterPrompt, { title, outline, dossier, words: String(words), minutes: String(minutes), acts, part_words: String(partWords) });

  return { system, prompt: chapterText };
}

/** Đầu vào dựng system prompt của kịch bản lịch sử. */
type ChapterSystemInput = {
  /** System prompt người viết. */
  writer: string;
  /** Giọng của kênh. */
  style: string;
};

/** System prompt lượt đầu: luật người viết cộng giọng của kênh. */
function chapterSystemText({ writer, style }: ChapterSystemInput): string {
  const systemText = promptText(StoryPromptKey.HistoryChapterSystem, { writer_system: writer, style });

  return systemText;
}

/** Lượt này là lượt CUỐI khi phần còn thiếu vừa một lượt dài. */
export const historyIsFinalPart = (written: number, target = HISTORY_TARGET_WORDS) => target - written <= HISTORY_PART_WORDS * 1.4;

/** Nhiệm vụ của lượt viết tiếp (ghép sau phần đã viết). */
export function historyContinueTask(written: number, target = HISTORY_TARGET_WORDS) {
  const common = continueCommonText();
  const acts = historyActs();
  if (historyIsFinalPart(written, target)) {
    const remaining = Math.max(target - written, HISTORY_PART_WORDS);
    const lastAct = acts[acts.length - 1];
    const finalText = promptText(StoryPromptKey.HistoryContinueFinal, { written: String(written), target: String(target), remaining: String(remaining), last_act: lastAct, common });

    return finalText;
  }

  const partWords = HISTORY_PART_WORDS;
  const middleAct = acts[1];
  const partText = promptText(StoryPromptKey.HistoryContinuePart, { written: String(written), target: String(target), part_words: String(partWords), middle_act: middleAct, common });

  return partText;
}

/** Câu dặn chung cho mọi lượt viết tiếp kịch bản lịch sử. */
function continueCommonText(): string {
  const commonText = promptText(StoryPromptKey.HistoryContinueCommon);

  return commonText;
}

/** Hết đề tài: AI đề xuất đề tài mới (mỗi đề tài kèm dòng Wikipedia tiếng Anh); đề tài nhạy cảm bị lọc lại ở service. */
export function historyOutlinePrompt(s: Series, previous: Pick<Chapter, "number" | "title">[], count: number) {
  const startAt = (previous.at(-1)?.number ?? 0) + 1;
  const endAt = startAt + count - 1;
  const { title } = s;
  const bible = s.bible.slice(0, OUTLINE_BIBLE_CHARS);
  const previousTopics = previous.map((c) => `- ${c.title}`).join("\n") || NO_PREVIOUS_TOPICS;
  const wikiLine = WIKI_LINE;
  const outlineText = promptText(StoryPromptKey.HistoryOutlinePrompt, { title, bible, previous_topics: previousTopics, count: String(count), start_at: String(startAt), end_at: String(endAt), wiki_line: wikiLine });

  return { system: historyWriterSystem(), prompt: outlineText };
}

/** Đề tài kế tiếp để viết: chương `outline` đầu tiên không "chờ sửa" (chưa có lỗi sự thật tồn đọng). */
export function pickChapterToWrite<T extends { status: string; factIssues: unknown }>(list: T[]): T | undefined {
  return list.find((c) => c.status === "outline" && c.factIssues == null);
}

/** Trạng thái đề tài trên trang quản lý kênh lịch sử. */
export type HistoryTopicStatus = "chua-viet" | "dang-viet" | "cho-sua" | "co-kich-ban" | "co-video";
export const HISTORY_STATUS_LABEL: Record<HistoryTopicStatus, string> = {
  "chua-viet": "Chưa viết",
  "dang-viet": "Đang viết",
  "cho-sua": "Chờ sửa",
  "co-kich-ban": "Có kịch bản",
  "co-video": "Có video",
};

/** Trạng thái hiển thị của một đề tài (ưu tiên: có video > chờ sửa > có kịch bản > đang viết > chưa viết). */
export function historyTopicStatus(c: { status: string; content: string; factIssues: unknown }, hasVideo: boolean): HistoryTopicStatus {
  if (hasVideo) return "co-video";
  if (c.factIssues != null) return "cho-sua";
  if (c.status === "draft" || c.status === "approved") return "co-kich-ban";
  return c.content.trim() ? "dang-viet" : "chua-viet";
}

/** Kiểm đề tài chủ kênh thêm tay: trả thông báo lỗi, hợp lệ thì null. */
export function validateHistoryTopic(title: string, wiki: string): string | null {
  if (!title.trim()) return "Cần tiêu đề đề tài.";
  if (!wiki.trim()) return "Cần tên bài Wikipedia tiếng Anh (để gom tư liệu).";
  if (isSensitiveTopic(`${title}\n${wiki}`)) return "Đề tài chạm vùng nhạy cảm chính trị — kênh đã chọn né.";
  return null;
}

/** Kịch bản lịch sử còn lỗi sự thật thì không được duyệt (duyệt = xếp hàng render). Trả lý do, được duyệt thì null. */
export function approvalBlockedReason(c: { factIssues: unknown }): string | null {
  return c.factIssues != null ? "Kịch bản còn lỗi sự thật — sửa rồi bấm “Soát lại” trước khi duyệt." : null;
}

/**
 * Giọng người dẫn (ivoi "History US", giọng ivoi làm riêng cho nội dung lịch sử) — chủ kênh chọn 22/11/2026 sau khi nghe 23 giọng nam:
 * 162 từ/phút, đúng nhịp phim tài liệu (150–190).
 */
export const HISTORY_IVOI_VOICE = "en_male_history_1";
/** Không tăng tốc giọng: kênh truyện nhân 1,2 cho nhịp nhanh, phim tài liệu cần chậm và chắc. */
export const HISTORY_TEMPO = 1;
