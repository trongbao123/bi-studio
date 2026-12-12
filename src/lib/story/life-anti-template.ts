// Chống rập khuôn giữa các truyện chuyện đời (audit 1/12/2026): ví dụ trong prompt bị AI chép nguyên văn sang nhiều truyện
// ("Có một việc tôi chưa từng dám kể…" ở 4 truyện), đồ vật "hộp thiếc / hộp bánh quy" lặp khắp nơi. Toàn hàm thuần —
// service đọc DB rồi truyền dữ liệu vào, prompt/biên tập chỉ nhận kết quả.
import { lifeMotifLabels, lifeMotifsIn, overusedMotifIds } from "./life-motif";

/** Cụm đã bị AI chép nguyên văn từ ví dụ trong prompt: cấm trong mọi truyện. */
export const LIFE_BANNED_PHRASES = [
  "Có một việc tôi chưa từng dám kể",
  "Để kể vì sao tôi ở",
  "ngồi mâm trên",
  "Ba giờ sáng, tôi ngồi dưới bếp",
  "Chuyện dài",
] as const;

/** Cụm sến/sáo trong thân truyện: Script Doctor bắt bằng máy và gửi Script Editor sửa (khác LIFE_BANNED_PHRASES — cụm bị AI chép nguyên văn từ prompt). */
export const LIFE_CLICHE_PHRASES = [
  "nước mắt tuôn như mưa",
  "nước mắt lăn dài trên gò má",
  "trái tim như vỡ vụn",
  "như có ai bóp nghẹt trái tim",
  "thời gian như ngừng trôi",
  "bầu trời như sụp đổ",
  "đau thắt từng khúc ruột",
] as const;

/** Chỉ cấm ở phần mở đầu: tự giới thiệu tuổi/tên là khối tiểu sử làm rơi người xem (28/11/2026). */
export const LIFE_OPENING_BANNED_PHRASES = ["Tôi năm nay", "Tôi tên là", "Tên tôi là"] as const;

/** Đồ vật AI dùng quá nhiều làm "bí mật trung tâm": chọn đồ vật khác. */
export const LIFE_OVERUSED_OBJECTS = ["hộp thiếc", "hộp bánh quy"] as const;

/** Đồ vật hay làm trung tâm truyện — dùng để nhận ra truyện trước xoay quanh vật gì. */
const OBJECT_NOUNS = [
  "hộp thiếc", "hộp bánh quy", "hộp sắt", "hộp gỗ", "chiếc hộp", "sổ tiết kiệm", "cuốn sổ", "sổ đỏ", "lá thư", "bức thư", "phong bì",
  "chiếc ví", "tấm ảnh", "bức ảnh", "nhẫn cưới", "chiếc nhẫn", "di chúc", "giấy khai sinh", "điện thoại", "tin nhắn", "đôi dép",
  "chiếc áo", "hộp cơm", "xe máy", "chiếc vòng", "giấy xét nghiệm", "băng cassette", "chiếc đồng hồ",
] as const;

/** Một truyện đã có: tiêu đề, đồ vật trung tâm, câu mở đầu, mô-típ chính, đoạn kết — thứ cần tránh lặp (`motifs`/`closing` vắng ở dữ liệu cũ). */
export type LifePastStory = { title: string; objects: string[]; opening: string; motifs?: string[]; closing?: string };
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
/** Số câu cuối của truyện làm "đoạn kết" để so trùng. */
const CLOSING_SENTENCES = 3;

const normalize = (text: string) => text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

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

const containsPhrase = (normalizedText: string, phrase: string) => ` ${normalizedText} `.includes(` ${normalize(phrase)} `);

/** Các cụm cấm xuất hiện trong văn bản (không phân biệt hoa thường/dấu câu). */
export function bannedPhraseHits(text: string, phrases: readonly string[] = LIFE_BANNED_PHRASES): string[] {
  const n = normalize(text);
  return phrases.filter((p) => containsPhrase(n, p));
}

function wordNgrams(text: string, n: number): Set<string> {
  const words = normalize(text).split(" ").filter(Boolean);
  const out = new Set<string>();
  for (let i = 0; i + n <= words.length; i++) out.add(words.slice(i, i + n).join(" "));
  return out;
}

/** Cụm n từ liên tiếp mà 3 câu đầu của `opening` trùng với 3 câu đầu của `previous`. Rỗng = không chép. */
export function sharedOpeningNgrams(opening: string, previous: string, n = OVERLAP_NGRAM): string[] {
  const theirs = wordNgrams(firstSentences(previous, OVERLAP_SENTENCES), n);
  return [...wordNgrams(firstSentences(opening, OVERLAP_SENTENCES), n)].filter((g) => theirs.has(g));
}

/**
 * Lỗi máy của đoạn mở đầu chuyện đời: cụm cấm (chép từ prompt), tự giới thiệu tuổi/tên, và trùng cụm 5 từ với câu mở đầu các truyện trước.
 * Rỗng = đạt. Dùng làm OpeningLint của biên tập viên.
 */
export function lifeOpeningIssues(opening: string, previousOpenings: readonly string[] = []): string[] {
  const issues: string[] = [];
  for (const p of bannedPhraseHits(opening)) issues.push(`Có cụm bị cấm vì đã lặp ở nhiều truyện: "${p}" — viết bằng lời hoàn toàn khác.`);
  for (const p of bannedPhraseHits(opening, LIFE_OPENING_BANNED_PHRASES)) issues.push(`Mở đầu bằng tự giới thiệu ("${p}…") — bỏ khối tiểu sử, ở lại trong cảnh đang xảy ra.`);
  for (const prev of previousOpenings) {
    const shared = sharedOpeningNgrams(opening, prev);
    if (shared.length) issues.push(`Câu mở đầu trùng cụm "${shared[0]}" với truyện trước ("${prev.slice(0, 70)}…") — đổi hẳn hình ảnh và cách nói.`);
  }
  return issues;
}

/** OpeningLint cho một bộ truyện: so với câu mở đầu các truyện gần đây. */
export const lifeOpeningLint = (avoid: LifeAvoid) => (opening: string) => lifeOpeningIssues(opening, avoid.stories.map((s) => s.opening));

/** Đồ vật trung tâm của truyện: tối đa `top` đồ vật được nhắc ≥ 3 lần, nhiều lần nhất trước. */
export function centralObjects(content: string, top = 2): string[] {
  const n = ` ${normalize(content)} `;
  return OBJECT_NOUNS.map((noun, order) => ({ noun, order, count: n.split(` ${normalize(noun)} `).length - 1 }))
    .filter((x) => x.count >= CENTRAL_MIN_MENTIONS)
    .sort((a, b) => b.count - a.count || a.order - b.order)
    .slice(0, top)
    .map((x) => x.noun);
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
    if (shared.length) return [`Đoạn kết trùng cụm "${shared[0]}" với truyện gần đây ("${prev.slice(0, 70)}…") — kết bằng cảnh/hình ảnh riêng của truyện này, không dùng câu kết chung.`];
  }
  return [];
}

/** Một truyện đã viết: `tail` là đoạn cuối (nội dung có thể bị cắt ở đầu nên đoạn kết đọc riêng); thiếu thì lấy từ chính `content`. */
export type LifeAvoidRow = { title: string; content: string; tail?: string };

/** Từ các truyện đã viết (cũ → mới) lấy `limit` truyện gần nhất có nội dung. */
export function lifeAvoidFromStories(rows: readonly LifeAvoidRow[], limit = LIFE_AVOID_STORIES): LifeAvoid {
  const stories = rows
    .filter((r) => r.content.trim())
    .slice(-limit)
    .map((r) => ({
      title: r.title,
      objects: centralObjects(r.content),
      opening: firstSentences(r.content, AVOID_OPENING_SENTENCES),
      motifs: lifeMotifsIn(r.content, MOTIF_MIN_MENTIONS),
      closing: lastSentences(r.tail ?? r.content, CLOSING_SENTENCES),
    }));
  return { stories };
}

/** Mô-típ quá tay (có ở hơn 2/5 truyện gần nhất) của bộ truyện: dùng cho khối prompt và để Architect loại hướng. */
export const lifeAvoidOverusedMotifs = (avoid: LifeAvoid | undefined): string[] => overusedMotifIds((avoid?.stories ?? []).map((s) => s.motifs ?? []));

const motifLines = (ids: readonly string[]) =>
  ids.length
    ? [`- Mô-típ đã lặp ở hơn 2/5 truyện gần nhất: ${lifeMotifLabels(ids).join("; ")}. KHÔNG dùng làm đồ vật / bí mật / cú ngoặt chính; thay bằng xung đột có người gây ra thật (con dâu–mẹ chồng, anh em tranh đất, chồng phản bội), không phải "hy sinh mơ hồ".`]
    : [];

/** Khối "KHÔNG DÙNG LẠI" cho prompt dàn ý / viết truyện; rỗng nếu chưa có truyện nào. */
export function lifeAvoidBlock(avoid: LifeAvoid | undefined): string {
  if (!avoid?.stories.length) return "";
  const objects = [...new Set(avoid.stories.flatMap((s) => s.objects))];
  return [
    "KHÔNG DÙNG LẠI (đã xuất hiện ở các truyện gần đây của kênh — người xem nhận ra ngay và chê rập khuôn):",
    `- Đồ vật trung tâm đã dùng: ${objects.length ? objects.join(", ") : "(không có)"}. Chọn đồ vật / bí mật khác hẳn.`,
    ...motifLines(lifeAvoidOverusedMotifs(avoid)),
    "- Câu mở đầu đã dùng (KHÔNG lặp ý, cụm từ hay cấu trúc câu):",
    ...avoid.stories.map((s) => `  • "${s.opening}"`),
  ].join("\n");
}

/** Luật chống rập khuôn dùng chung cho prompt viết / dàn ý. */
export const LIFE_ANTI_TEMPLATE_RULE = [
  `CẤM các cụm sau (đã bị lặp ở nhiều truyện): ${LIFE_BANNED_PHRASES.map((p) => `"${p}"`).join(", ")}.`,
  `Đồ vật ${LIFE_OVERUSED_OBJECTS.map((o) => `"${o}"`).join(", ")} đã dùng quá nhiều — chọn đồ vật khác (cuốn sổ, chiếc áo, đôi dép, cuộn băng, tờ giấy…) hoặc một bí mật không gắn với đồ vật.`,
  "Mọi mô tả kiểu mở đầu chỉ là HƯỚNG — tự nghĩ câu chữ, hình ảnh, thời điểm riêng của truyện này, không chép cấu trúc câu từ bất kỳ ví dụ nào.",
].join("\n");

/**
 * Ngôi kể: dàn ý chọn theo truyện (8/12/2026 chủ kênh: "để AI chọn") — "tôi" hoặc ngôi thứ ba. Xưng "tôi" thì người kể phải đúng
 * nhân vật chính tiêu đề nói tới (audit: tiêu đề về con trai/cha nhưng người kể là người vợ).
 */
export const LIFE_NARRATOR_ROLE_RULE =
  "NGƯỜI KỂ: chọn ngôi hợp truyện này — xưng 'tôi' (tâm sự, day dứt) hoặc ngôi thứ ba (kể về 'bà Năm', 'ông Tư'… khi cần nhìn nhiều phía). " +
  "Xưng 'tôi' thì 'tôi' PHẢI chính là nhân vật chính tiêu đề nói tới, không phải người vợ hay người ngoài; không để tiêu đề và người kể lệch vai.";
