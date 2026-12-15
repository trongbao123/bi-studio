// Tiêu đề chuyện đời. Audit 1/12/2026: tiêu đề tệ nhất lộ kết quả. Số liệu 28 ngày (10/12/2026, n=8 video dài): reach tập trung ở 2 họ đề tài —
// cha/mẹ già bị con cái/con dâu đuổi hoặc bỏ rơi, và vợ/chồng phát hiện bí mật. Điện thoại cắt ở ~45 ký tự → hook phải nằm đầu.
// Đo 12/12/2026 trên 28 chương chờ (n=28, đọc DB): chỉ 6 đuôi cảm xúc xoay vòng ("Bàng Hoàng", "Đẫm Nước Mắt"…) và khung
// "[vai] + [N tuổi/N năm] + [bị/giấu]" lặp khắp nơi nên YouTube ngừng đẩy → bỏ đuôi cố định, kiểm trùng với các tiêu đề gần nhất.
// Phần thuần: luật, kiểm tra, chọn phương án.

import { LIFE_PUBLIC_TITLE_LIMIT } from "./constants/life-publication.constant";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptList, promptText } from "@/lib/prompts/store";

/** Giới hạn dùng chung với tiêu đề công khai. */
export const LIFE_TITLE_MAX_CHARS = LIFE_PUBLIC_TITLE_LIMIT;
/** Điện thoại cắt tiêu đề quanh ngần này ký tự: vai + con số + hành động phải nằm trong đó. */
export const LIFE_TITLE_HOOK_CHARS = 45;
/** Số phương án tiêu đề mỗi truyện (tiêu đề truyện + 2 phương án AI). */
export const LIFE_TITLE_OPTIONS = 3;
/** Số tiêu đề gần nhất của kênh dùng để kiểm trùng đuôi và khung mở đầu. */
export const LIFE_TITLE_RECENT_WINDOW = 6;
/** Số từ đầu tiêu đề tạo thành "khung mở đầu". */
const FRAME_WORDS = 3;
/** Đuôi của tiêu đề không có dấu ngắt: ngần này từ cuối. */
const TAIL_FALLBACK_WORDS = 3;
/** Đuôi ngắn nhất (số từ) còn tính là "chứa" trong đuôi dài hơn khi so trùng. */
const TAIL_MIN_CONTAINED_WORDS = 2;

/** Khuôn tiêu đề kênh chuyện đời — mô tả trừu tượng, KHÔNG ví dụ nguyên văn (AI chép ví dụ sang nhiều truyện). */
export function lifeTitleRule(elderAudience = false): string {
  const rule = promptText(LifePromptKey.TitleRule, { maxChars: String(LIFE_TITLE_MAX_CHARS), hookChars: String(LIFE_TITLE_HOOK_CHARS) });
  if (!elderAudience) {
    return rule;
  }

  const elder = promptText(LifePromptKey.ElderTitleRule);

  return `${rule}\n${elder}`;
}

/** Phần tiêu đề còn hiển thị khi bị cắt ở HOOK_CHARS (cắt ở ranh giới từ). */
export function titleHook(title: string, limit = LIFE_TITLE_HOOK_CHARS): string {
  const t = title.trim();
  if (t.length <= limit) return t;
  const cut = t.slice(0, limit);
  const lastSpace = cut.lastIndexOf(" ");
  return (t[limit] === " " || lastSpace < 0 ? cut : cut.slice(0, lastSpace)).trim();
}

/** Cờ regex của các mẫu lexicon tiêu đề: không phân biệt hoa thường. */
const TITLE_PATTERN_FLAGS = "i";

/** Mẫu nhận ra tiêu đề lộ kết quả (đọc từ kho prompt). */
function outcomeRevealPatterns(): RegExp[] {
  const sources = promptList(LifePromptKey.TitleOutcomePatterns);

  return sources.map((source) => new RegExp(source, TITLE_PATTERN_FLAGS));
}
const EPISODE_NUMBER = /\b(tập|phần|chương)\s*\d+/i;
/** Mẫu nhận ra tiêu đề lấy bệnh tật làm vế đầu (đọc từ kho prompt). */
function medicalHeadlinePattern(): RegExp {
  const [source] = promptList(LifePromptKey.TitleMedicalPattern);

  return new RegExp(source, TITLE_PATTERN_FLAGS);
}
/** Kết bằng câu hỏi về đồ vật: được phép nhưng không được là lựa chọn mặc định (xoay vòng đuôi cảm xúc). */
/** Mẫu nhận ra tiêu đề kết bằng câu hỏi về đồ vật (đọc từ kho prompt). */
function objectQuestionTailPattern(): RegExp {
  const [source] = promptList(LifePromptKey.TitleObjectTailPattern);

  return new RegExp(source, TITLE_PATTERN_FLAGS);
}

const titleWords = (text: string) => text.normalize("NFC").toLowerCase().replace(/\d+/g, "#").replace(/[^\p{L}\p{N}#\s]/gu, " ").split(/\s+/).filter(Boolean);

const TAIL_SEPARATOR = /[,:;–—]|\s-\s/;

/** Khung mở đầu: vài từ đầu (con số quy về một ký hiệu để "62 tuổi" và "70 tuổi" là cùng khung). */
const titleFrame = (title: string) => titleWords(title).slice(0, FRAME_WORDS).join(" ");

/** Đuôi tiêu đề: vế sau dấu ngắt cuối; không có dấu ngắt thì vài từ cuối. */
function titleTail(title: string): string {
  const segments = title.split(TAIL_SEPARATOR).map((segment) => segment.trim()).filter(Boolean);
  const tail = segments.length > 1 ? segments[segments.length - 1] : title;
  const words = titleWords(tail);
  return (segments.length > 1 ? words : words.slice(-TAIL_FALLBACK_WORDS)).join(" ");
}

function sameTail(a: string, b: string): boolean {
  if (!a || !b) return false;
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  return shorter === longer || (shorter.split(" ").length >= TAIL_MIN_CONTAINED_WORDS && ` ${longer} `.includes(` ${shorter} `));
}

/** Lỗi của một tiêu đề so với các tiêu đề gần nhất của kênh (cũ → mới): trùng đuôi, trùng khung mở đầu. */
function recentTitleProblems(title: string, recentTitles: readonly string[]): string[] {
  const recent = recentTitles.slice(-LIFE_TITLE_RECENT_WINDOW);
  const problems: string[] = [];
  if (recent.some((other) => sameTail(titleTail(title), titleTail(other)))) problems.push("trùng đuôi với tiêu đề gần đây");
  if (recent.some((other) => titleFrame(title) && titleFrame(title) === titleFrame(other))) problems.push("trùng khung mở đầu với tiêu đề gần đây");
  return problems;
}

/** Lỗi của một tiêu đề theo luật kênh và so với `recentTitles` (heuristic máy, không thay biên tập viên). Rỗng = ổn. */
export function lifeTitleProblems(title: string, recentTitles: readonly string[] = []): string[] {
  const t = title.trim();
  const problems: string[] = [];
  if (t.length > LIFE_TITLE_MAX_CHARS) problems.push(`dài ${t.length} ký tự (tối đa ${LIFE_TITLE_MAX_CHARS})`);
  if (outcomeRevealPatterns().some((re) => re.test(t))) problems.push("lộ kết quả");
  if (EPISODE_NUMBER.test(t)) problems.push("có số tập");
  if (medicalHeadlinePattern().test(titleHook(t))) problems.push("bệnh tật làm vế đầu");
  if (objectQuestionTailPattern().test(t)) problems.push("kết bằng câu hỏi đồ vật");
  return [...problems, ...recentTitleProblems(t, recentTitles)];
}

/** Phương án tiêu đề: tiêu đề truyện đứng đầu, rồi các phương án AI (bỏ trùng/rỗng), tối đa LIFE_TITLE_OPTIONS. */
export function lifeTitleOptions(title: string, alternatives: readonly string[] | undefined): string[] {
  const seen = new Set<string>();
  return [title, ...(alternatives ?? [])]
    .map((t) => t.trim())
    .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
    .slice(0, LIFE_TITLE_OPTIONS);
}

/**
 * Chọn tiêu đề: bỏ phương án vi phạm luật hoặc trùng `recentTitles` (nếu còn phương án sạch); có điểm vidIQ thì lấy điểm cao nhất,
 * không thì phương án đứng đầu (tiêu đề truyện). Hoà điểm → phương án đứng trước. Mảng rỗng → chuỗi rỗng.
 */
export function pickLifeTitle(options: readonly { title: string; score: number | null }[], recentTitles: readonly string[] = []): string {
  const clean = options.filter((o) => !lifeTitleProblems(o.title, recentTitles).length);
  const pool = clean.length ? clean : options;
  if (!pool.length) return "";
  if (pool.every((o) => o.score == null)) return pool[0].title;
  return pool.reduce((best, o) => ((o.score ?? -1) > (best.score ?? -1) ? o : best)).title;
}
