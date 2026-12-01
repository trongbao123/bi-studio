// Tiêu đề chuyện đời (audit 1/12/2026): tiêu đề tốt nhất có đuôi cảm xúc ở cuối ("cái kết đẫm nước mắt", "Bàng Hoàng… Đáng Sợ"),
// tiêu đề tệ nhất lộ kết quả. Điện thoại cắt ở ~45 ký tự → hook phải nằm đầu. Phần thuần: luật, đuôi xoay vòng, kiểm tra, chọn phương án.

export const LIFE_TITLE_MAX_CHARS = 70;
/** Điện thoại cắt tiêu đề quanh ngần này ký tự: vai + con số + hành động phải nằm trong đó. */
export const LIFE_TITLE_HOOK_CHARS = 45;
/** Số phương án tiêu đề mỗi truyện (tiêu đề truyện + 2 phương án AI). */
export const LIFE_TITLE_OPTIONS = 3;

/** Đuôi cảm xúc ở cuối tiêu đề (chỉ gợi cảm xúc, không nói kết quả) — xoay vòng theo số truyện. */
export const LIFE_TITLE_CUES = [
  "Cái Kết Đẫm Nước Mắt",
  "Bàng Hoàng",
  "Cái Kết Không Ai Ngờ Tới",
  "Đáng Sợ",
  "Nghẹn Ngào",
  "Ai Nghe Cũng Rơi Nước Mắt",
] as const;

/** Đuôi cảm xúc gợi ý cho truyện số `n` (xoay vòng, an toàn với số âm). */
export const lifeTitleCue = (n: number) => LIFE_TITLE_CUES[((n % LIFE_TITLE_CUES.length) + LIFE_TITLE_CUES.length) % LIFE_TITLE_CUES.length];

/** Khuôn tiêu đề kênh chuyện đời — mô tả trừu tượng, KHÔNG ví dụ nguyên văn (AI chép ví dụ sang nhiều truyện). */
export const LIFE_TITLE_RULE =
  "CÔNG THỨC: [vai vế đời thường + hoàn cảnh có CON SỐ cụ thể (tuổi, số năm, số tiền, số con)] + [hành động phũ hoặc khoảnh khắc đau] + [đuôi cảm xúc ở cuối, KHÔNG nói kết quả]. " +
  `Tối đa ${LIFE_TITLE_MAX_CHARS} ký tự; HOOK (vai + con số + hành động) nằm trong ${LIFE_TITLE_HOOK_CHARS} ký tự đầu vì điện thoại cắt tiêu đề ở đó. ` +
  `Đuôi cảm xúc xoay vòng giữa: ${LIFE_TITLE_CUES.join(" / ")} — KHÔNG luôn kết bằng câu hỏi về đồ vật ('…Có Gì?', '…Là Của Ai?'). ` +
  "CẤM: tiết lộ kết quả / bước ngoặt (ai thắng, ai bị trừng phạt, sự thật là gì, được tha thứ chưa); lấy bệnh tật, viện phí, tên bệnh làm vế đầu (bệnh chỉ là bối cảnh); tên nhân vật; 'có thật'; số tập. " +
  "Vẫn phải gây tò mò: giữ lại đúng sự thật ở cuối truyện. Đúng với nội dung truyện, KHÔNG bịa chi tiết. VIẾT HOA chữ cái đầu mỗi từ. Vai vế trong tiêu đề là vai của người kể 'tôi'.";

/** Phần tiêu đề còn hiển thị khi bị cắt ở HOOK_CHARS (cắt ở ranh giới từ). */
export function titleHook(title: string, limit = LIFE_TITLE_HOOK_CHARS): string {
  const t = title.trim();
  if (t.length <= limit) return t;
  const cut = t.slice(0, limit);
  const lastSpace = cut.lastIndexOf(" ");
  return (t[limit] === " " || lastSpace < 0 ? cut : cut.slice(0, lastSpace)).trim();
}

const OUTCOME_REVEAL = [/vẫn bị/i, /cuối cùng/i, /hoá ra|hóa ra/i, /được tha thứ/i, /nhận (lấy )?quả báo|trả giá/i, /bị (bắt|trừng phạt|vạch trần)/i];
const MEDICAL_HEADLINE = /ung thư|bệnh viện|viện phí|nhập viện|chẩn đoán|di căn|suy thận|u não|đột quỵ|nằm viện/i;
/** Kết bằng câu hỏi về đồ vật: được phép nhưng không được là lựa chọn mặc định (xoay vòng đuôi cảm xúc). */
const OBJECT_QUESTION_TAIL = /(có gì|là của ai|là gì|của ai)\s*\??\s*$/i;

/** Lỗi của một tiêu đề theo luật kênh (heuristic máy, không thay biên tập viên). Rỗng = ổn. */
export function lifeTitleProblems(title: string): string[] {
  const t = title.trim();
  const problems: string[] = [];
  if (t.length > LIFE_TITLE_MAX_CHARS) problems.push(`dài ${t.length} ký tự (tối đa ${LIFE_TITLE_MAX_CHARS})`);
  if (OUTCOME_REVEAL.some((re) => re.test(t))) problems.push("lộ kết quả");
  if (MEDICAL_HEADLINE.test(titleHook(t))) problems.push("bệnh tật làm vế đầu");
  if (OBJECT_QUESTION_TAIL.test(t)) problems.push("kết bằng câu hỏi đồ vật");
  return problems;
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
 * Chọn tiêu đề: bỏ phương án vi phạm luật (nếu còn phương án sạch); có điểm vidIQ thì lấy điểm cao nhất, không thì phương án đứng đầu
 * (tiêu đề truyện). Hoà điểm → phương án đứng trước. Mảng rỗng → chuỗi rỗng.
 */
export function pickLifeTitle(options: readonly { title: string; score: number | null }[]): string {
  const clean = options.filter((o) => !lifeTitleProblems(o.title).length);
  const pool = clean.length ? clean : options;
  if (!pool.length) return "";
  if (pool.every((o) => o.score == null)) return pool[0].title;
  return pool.reduce((best, o) => ((o.score ?? -1) > (best.score ?? -1) ? o : best)).title;
}

/** Gợi ý đuôi cảm xúc cho từng truyện trong dàn ý (số truyện → đuôi). */
export const lifeTitleCueLines = (startAt: number, count: number) =>
  Array.from({ length: count }, (_, i) => `truyện ${startAt + i}: đuôi "${lifeTitleCue(startAt + i)}" (hoặc cảm xúc tương đương)`).join("; ");
