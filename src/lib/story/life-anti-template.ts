/** Chống rập khuôn giữa các truyện chuyện đời; hàm thuần, bộ cụm/đồ vật đọc từ kho prompt sau khi pack đã nạp. */
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptList, promptText } from "@/lib/prompts/store";
import { lifeMotifLabels, lifeMotifsIn, overusedMotifIds } from "./life-motif";
import { bodyEventIssues, bodyWithoutLeadTeaser } from "./life-teaser";
import type { OpeningStyle } from "./enums/OpeningStyle.enum";
import { openingHookIssues } from "./life-opening-hook";
import type { LifeOpeningLintContext } from "./life-opening-context";
import { titleInBodyIssues } from "./life-story-name";
import { openingDictionIssues } from "./life-opening-diction";
import { LIFE_OPENING_LISTENING_CHARS } from "./life-opening-style";
import { normalizeText, wordNgrams } from "./life-teaser-text";
import { lifeStoryNames, type LifeNameSource } from "./life-names";

export { LIFE_OPENING_NEWS_PHRASES, openingDictionIssues } from "./life-opening-diction";

/** Audience requests reserved for the channel introduction. */
export const LIFE_BODY_CHANNEL_CTA = /(?:đăng k[ýí]|subscribe|theo dõi)\s+(?:cho\s+)?kênh|(?:bấm|nhấn|ấn|thả)\s+(?:nút\s+)?(?:like|thích|đăng k[ýí]|chia sẻ|chuông\s+(?:thông báo|(?:của\s+)?kênh))|(?:xin|hãy|nhớ|đừng quên)\s+(?:like|chia sẻ (?:video|kênh|tập truyện)|thích video)|chia sẻ (?:video|kênh) này/iu;

/** Khoảng vị trí (tỉ lệ độ dài thân) cho phép lời mời đăng ký kênh: quanh 55–65% theo đối thủ. */
const LIFE_BODY_CTA_WINDOW = { start: 0.5, end: 0.7 } as const;

/** Có lời mời tương tác kênh nằm ngoài khoảng giữa truyện (đầu hoặc cuối truyện) không. */
export function hasMisplacedChannelCta(body: string): boolean {
  return misplacedChannelCta(body) !== undefined;
}

/** First misplaced invitation, relative to the story body.
 * @param body - Story without teaser
 * @returns Misplaced call to action if present
 */
export function misplacedChannelCta(body: string) {
  const pattern = new RegExp(LIFE_BODY_CHANNEL_CTA.source, "giu");
  const length = Math.max(body.length, 1);
  const isMisplaced = (match: RegExpMatchArray) => {
    const position = (match.index ?? 0) / length;

    return position < LIFE_BODY_CTA_WINDOW.start || position > LIFE_BODY_CTA_WINDOW.end;
  };

  return [...body.matchAll(pattern)].find(isMisplaced);
}

/** Cụm bị cấm trong mọi truyện (AI đã chép nguyên văn từ ví dụ prompt). */
export function lifeBannedPhrases(): string[] {
  return promptList(LifePromptKey.BannedPhrases);
}

/** Cụm sến/sáo trong thân truyện: Script Doctor bắt bằng máy và gửi Script Editor sửa (khác cụm bị cấm vì chép từ prompt). */
export function lifeClichePhrases(): string[] {
  return promptList(LifePromptKey.ClichePhrases);
}

/** Danh sách mở đầu lịch sử để đọc golden cũ; lint hiện tại cho phép tự giới thiệu tên và tuổi. */
export function lifeOpeningBannedPhrases(): string[] {
  return promptList(LifePromptKey.OpeningBannedPhrases);
}

/** Đồ vật AI dùng quá nhiều làm bí mật trung tâm. */
export function lifeOverusedObjects(): string[] {
  return promptList(LifePromptKey.OverusedObjects);
}

/** Đồ vật hay làm trung tâm truyện, dùng để nhận ra truyện trước xoay quanh vật gì. */
function objectNouns(): string[] {
  return promptList(LifePromptKey.ObjectNouns);
}

/** Ghép danh sách thành chuỗi `"a", "b"` để đưa vào luật. */
function quotedList(items: readonly string[]): string {
  const quoted = items.map(item => `"${item}"`);

  return quoted.join(", ");
}

/** Một truyện đã có: tiêu đề, đồ vật trung tâm, câu mở đầu, mô-típ chính, đoạn kết — thứ cần tránh lặp (`motifs`/`closing` vắng ở dữ liệu cũ). */
export type LifePastStory = {
  /** Tiêu đề truyện. */
  title: string;
  /** Đồ vật trung tâm. */
  objects: string[];
  /** Hai câu mở đầu. */
  opening: string;
  /** Mô-típ chính. */
  motifs?: string[];
  /** Đoạn kết. */
  closing?: string;
  /** Tên riêng nhân vật (hồ sơ + tiêu đề), dùng để tránh lặp tên. */
  names?: string[];
};
export type LifeAvoid = { stories: LifePastStory[] };

/** Số truyện gần nhất đưa vào danh sách "không dùng lại". */
export const LIFE_AVOID_STORIES = 10;
/** Số câu đầu của mỗi truyện lấy làm "đã dùng". */
const AVOID_OPENING_SENTENCES = 2;
/** Độ dài cụm từ (số từ liên tiếp) tính là chép: 5 từ trùng nhau trong 3 câu đầu hầu như không phải ngẫu nhiên. */
export const OVERLAP_NGRAM = 5;
const OVERLAP_SENTENCES = 3;
/** Đồ vật chỉ tính là "trung tâm" khi được nhắc ít nhất ngần này lần. */
const CENTRAL_MIN_MENTIONS = 3;
/** Mô-típ chỉ tính là "chính" của truyện dài khi được nhắc ít nhất ngần này lần. */
const MOTIF_MIN_MENTIONS = 3;
/** Số ký tự cuối truyện nạp từ DB để dựng đoạn kết (nội dung đầy đủ ~100KB, chỉ cần phần cuối). */
export const LIFE_CLOSING_TAIL_CHARS = 1500;
/** Số truyện gần nhất đem đoạn kết ra so trùng. */
export const LIFE_CLOSING_WINDOW = 5;
/** Số ký tự đầu của truyện trước trích dẫn trong lỗi trùng cụm. */
const PREVIOUS_EXCERPT_CHARS = 70;
/** Số câu cuối của truyện làm "đoạn kết" để so trùng. */
const CLOSING_SENTENCES = 3;

/** Tách câu theo dấu kết câu (kể cả khi dấu nằm trước ngoặc kép đóng). */
export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?…]["”']?)\s+/)
    .filter(Boolean);
}

/** `count` câu đầu của văn bản, nối lại. */
export const firstSentences = (text: string, count: number) => splitSentences(text).slice(0, count).join(" ");

/** Chuẩn hoá chữ để so khớp, dùng chung bản của life-teaser. */
const normalize = normalizeText;

const containsPhrase = (normalizedText: string, phrase: string) => ` ${normalizedText} `.includes(` ${normalize(phrase)} `);

/** Các cụm cấm xuất hiện trong văn bản (không phân biệt hoa thường/dấu câu). */
export function bannedPhraseHits(text: string, phrases: readonly string[] = lifeBannedPhrases()): string[] {
  const n = normalize(text);

  return phrases.filter((p) => containsPhrase(n, p));
}

/** Cụm n từ liên tiếp mà 3 câu đầu của `opening` trùng với 3 câu đầu của `previous`. Rỗng = không chép. */
export function sharedOpeningNgrams(opening: string, previous: string, n = OVERLAP_NGRAM): string[] {
  const theirs = wordNgrams(firstSentences(previous, OVERLAP_SENTENCES), n);
  return [...wordNgrams(firstSentences(opening, OVERLAP_SENTENCES), n)].filter((g) => theirs.has(g));
}

/**
 * Lỗi máy của đoạn mở đầu chuyện đời: cụm cấm (chép từ prompt), trùng cụm 5 từ với câu mở đầu các truyện trước,
 * và (C2, 14/12/2026) 1300 ký tự đầu chưa có biến cố nào — video #8 mở bằng tả kho rơm/xe đạp/bữa cơm mà AI chấm vẫn cho qua.
 * Rỗng = đạt. Dùng làm OpeningLint của biên tập viên.
 */
export function lifeOpeningIssues(opening: string, previousOpenings: readonly string[] = [], style?: OpeningStyle | null, title = ""): string[] {
  const firstMinutes = opening.slice(0, LIFE_OPENING_LISTENING_CHARS);
  const issues = openingDictionIssues(firstMinutes);
  for (const phrase of bannedPhraseHits(opening)) {
    issues.push(promptText(LifePromptKey.IssueBannedPhrase, { phrase }));
  }
  for (const prev of previousOpenings) {
    const shared = sharedOpeningNgrams(opening, prev);
    if (!shared.length) continue;

    const previous = prev.slice(0, PREVIOUS_EXCERPT_CHARS);
    issues.push(promptText(LifePromptKey.IssueOpeningOverlap, { shared: shared[0], previous }));
  }
  issues.push(...bodyEventIssues(opening, style), ...openingHookIssues(opening), ...titleInBodyIssues(opening, title));

  return issues;
}

/** OpeningLint cho một bộ truyện: so với câu mở đầu các truyện gần đây. */
export function lifeOpeningLint(avoid: LifeAvoid, context: LifeOpeningLintContext = {}) {
  const previousOpenings = avoid.stories.map((story) => story.opening);

  return (opening: string) => lifeOpeningIssues(opening, previousOpenings, context.style, context.title);
}

/** Đồ vật trung tâm của truyện: tối đa `top` đồ vật được nhắc ≥ 3 lần, nhiều lần nhất trước. */
export function centralObjects(content: string, top = 2): string[] {
  const n = ` ${normalize(content)} `;
  const counted = objectNouns().map((noun, order) => ({ noun, order, count: n.split(` ${normalize(noun)} `).length - 1 }));
  const frequent = counted.filter((x) => x.count >= CENTRAL_MIN_MENTIONS);
  const ranked = frequent.sort((a, b) => b.count - a.count || a.order - b.order);
  const central = ranked.slice(0, top).map((x) => x.noun);

  return central;
}

/** `count` câu cuối của văn bản, nối lại. */
export const lastSentences = (text: string, count: number) => splitSentences(text).slice(-count).join(" ");

/** Cụm n từ liên tiếp mà đoạn kết (3 câu cuối) của `ending` trùng với đoạn kết của `previous`. Rỗng = không chép. */
export function sharedClosingNgrams(ending: string, previous: string, n = OVERLAP_NGRAM): string[] {
  const theirs = wordNgrams(previous, n);
  return [...wordNgrams(lastSentences(ending, CLOSING_SENTENCES), n)].filter((g) => theirs.has(g));
}

/** Một dòng báo lỗi nếu đoạn kết của kịch bản chép cụm từ kết của một truyện gần đây; rỗng = không trùng. */
export function lifeClosingIssues(content: string, previousClosings: readonly string[]): string[] {
  for (const prev of previousClosings) {
    const shared = sharedClosingNgrams(content, prev);
    if (!shared.length) continue;

    const previous = prev.slice(0, PREVIOUS_EXCERPT_CHARS);

    return [promptText(LifePromptKey.IssueClosingOverlap, { shared: shared[0], previous })];
  }

  return [];
}

/** Một truyện đã viết: `tail` là đoạn cuối (nội dung có thể bị cắt ở đầu nên đoạn kết đọc riêng); thiếu thì lấy từ chính `content`. */
export type LifeAvoidRow = {
  /** Tiêu đề truyện. */
  title: string;
  /** Nội dung (có thể cắt đầu). */
  content: string;
  /** Đoạn cuối nội dung. */
  tail?: string;
  /** Hồ sơ truyện đã lưu (lấy tên nhân vật). */
  storyBible?: LifeNameSource["storyBible"];
};

/** Từ các truyện đã viết (cũ → mới) lấy `limit` truyện gần nhất có nội dung. */
export function lifeAvoidFromStories(rows: readonly LifeAvoidRow[], limit = LIFE_AVOID_STORIES): LifeAvoid {
  const stories = rows
    .filter((r) => r.content.trim())
    .slice(-limit)
    .map((r) => ({
      title: r.title,
      objects: centralObjects(r.content),
      opening: firstSentences(bodyWithoutLeadTeaser(r.content), AVOID_OPENING_SENTENCES),
      motifs: lifeMotifsIn(r.content, MOTIF_MIN_MENTIONS),
      closing: lastSentences(r.tail ?? r.content, CLOSING_SENTENCES),
      names: lifeStoryNames({ title: r.title, storyBible: r.storyBible }),
    }));
  return { stories };
}

/** Mô-típ quá tay (có ở hơn 2/5 truyện gần nhất) của bộ truyện: dùng cho khối prompt và để Architect loại hướng. */
export const lifeAvoidOverusedMotifs = (avoid: LifeAvoid | undefined): string[] => overusedMotifIds((avoid?.stories ?? []).map((s) => s.motifs ?? []));

/** Dòng nhắc mô-típ đã lặp; rỗng khi không có mô-típ nào quá tay. */
function motifLines(ids: readonly string[]): string[] {
  if (!ids.length) return [];

  const labels = lifeMotifLabels(ids).join("; ");

  return [promptText(LifePromptKey.AvoidMotifLine, { labels })];
}

/** Khối "KHÔNG DÙNG LẠI" cho prompt dàn ý / viết truyện; rỗng nếu chưa có truyện nào. */
export function lifeAvoidBlock(avoid: LifeAvoid | undefined): string {
  if (!avoid?.stories.length) return "";
  const objects = [...new Set(avoid.stories.flatMap((s) => s.objects))];
  const objectsText = objects.length ? objects.join(", ") : "(không có)";
  const motifBlock = motifLines(lifeAvoidOverusedMotifs(avoid));
  const openingLines = avoid.stories.map((s) => `  • "${s.opening}"`);
  const allNames = avoid.stories.flatMap((s) => s.names ?? []);
  const names = [...new Set(allNames)];
  const namesText = names.join(", ");
  const nameLine = promptText(LifePromptKey.AvoidNamesLine, { names: namesText });
  const nameLines = names.length ? [nameLine] : [];
  const lines = [
    promptText(LifePromptKey.AvoidHeader),
    promptText(LifePromptKey.AvoidObjectsLine, { objects: objectsText }),
    ...nameLines,
    ...motifBlock,
    promptText(LifePromptKey.AvoidOpeningsHeader),
    ...openingLines,
  ];

  return lines.join("\n");
}

/** Luật chống rập khuôn dùng chung cho prompt viết / dàn ý. */
export function lifeAntiTemplateRule(): string {
  const phrases = quotedList(lifeBannedPhrases());
  const objects = quotedList(lifeOverusedObjects());
  const lines = [
    promptText(LifePromptKey.AntiTemplateBannedLine, { phrases }),
    promptText(LifePromptKey.AntiTemplateObjectsLine, { objects }),
    promptText(LifePromptKey.AntiTemplateFreeLine),
  ];

  return lines.join("\n");
}

/**
 * Ngôi kể: dàn ý chọn theo truyện (8/12/2026 chủ kênh: "để AI chọn") — "tôi" hoặc ngôi thứ ba. Xưng "tôi" thì người kể phải đúng
 * nhân vật chính tiêu đề nói tới (audit: tiêu đề về con trai/cha nhưng người kể là người vợ).
 */
export function lifeNarratorRoleRule(): string {
  return promptText(LifePromptKey.NarratorRoleRule);
}
