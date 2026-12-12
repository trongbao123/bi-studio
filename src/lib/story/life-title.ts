// Tiêu đề chuyện đời. Audit 1/12/2026: tiêu đề tệ nhất lộ kết quả. Số liệu 28 ngày (10/12/2026, n=8 video dài): reach tập trung ở 2 họ đề tài —
// cha/mẹ già bị con cái/con dâu đuổi hoặc bỏ rơi, và vợ/chồng phát hiện bí mật. Điện thoại cắt ở ~45 ký tự → hook phải nằm đầu.
// Đo 12/12/2026 trên 28 chương chờ (n=28, đọc DB): chỉ 6 đuôi cảm xúc xoay vòng ("Bàng Hoàng", "Đẫm Nước Mắt"…) và khung
// "[vai] + [N tuổi/N năm] + [bị/giấu]" lặp khắp nơi nên YouTube ngừng đẩy → bỏ đuôi cố định, kiểm trùng với các tiêu đề gần nhất.
// Phần thuần: luật, kiểm tra, chọn phương án.

export const LIFE_TITLE_MAX_CHARS = 75;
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
export const LIFE_TITLE_RULE =
  "CÔNG THỨC: [một CẶP quan hệ cụ thể (mẹ–con dâu, cha–con gái, vợ–chồng, anh–em)] + [một hành động hoặc hình ảnh nhìn thấy được, GIẤU phần còn lại: bỏ lửng bằng một câu hỏi hoặc một chi tiết lạ chưa giải thích]. " +
  `Dài khoảng 55–${LIFE_TITLE_MAX_CHARS} ký tự (tối đa ${LIFE_TITLE_MAX_CHARS}); HOOK (vai + hành động) nằm trong ${LIFE_TITLE_HOOK_CHARS} ký tự đầu vì điện thoại cắt ở đó. ` +
  "Mỗi tiêu đề một nhịp riêng: KHÔNG kết bằng đuôi cảm xúc cố định lặp từ video khác, KHÔNG mở bằng cùng khung [vai + N tuổi/N năm + bị/giấu] như các tiêu đề đã có ở trên. Con số chỉ thêm khi là điểm đau thật của truyện. " +
  "NGÔN NGỮ CỦA NGÁCH: hai họ đề tài được YouTube đẩy là (1) cha/mẹ già bị con cái hoặc con dâu đuổi khỏi nhà / bỏ rơi / chặn ngoài cổng; (2) vợ hoặc chồng phát hiện bí mật (sau khi người kia mất, trong đồ vật cũ, trong điện thoại). Dùng từ gọi quan hệ phổ thông (mẹ, con trai, con dâu, vợ, chồng, người cha) và động từ cụ thể, KHÔNG từ văn vẻ. " +
  "CẤM: tiết lộ kết quả / lý do / sự thật (ai thắng, vì sao họ làm vậy, bí mật là gì, được tha thứ chưa); lấy bệnh tật, viện phí làm vế đầu (bệnh chỉ là bối cảnh); " +
  "vế mơ hồ không có hình ảnh ('đánh đổi tất cả vì mình', 'mới biết sự thật') thay cho sự việc cụ thể; tên nhân vật; 'có thật'; số tập. " +
  "Đúng với nội dung truyện, KHÔNG bịa chi tiết. VIẾT HOA chữ cái đầu mỗi từ. Truyện kể ngôi 'tôi' thì vai vế trong tiêu đề là vai của người kể.";

/** Phần tiêu đề còn hiển thị khi bị cắt ở HOOK_CHARS (cắt ở ranh giới từ). */
export function titleHook(title: string, limit = LIFE_TITLE_HOOK_CHARS): string {
  const t = title.trim();
  if (t.length <= limit) return t;
  const cut = t.slice(0, limit);
  const lastSpace = cut.lastIndexOf(" ");
  return (t[limit] === " " || lastSpace < 0 ? cut : cut.slice(0, lastSpace)).trim();
}

const OUTCOME_REVEAL = [
  /vẫn bị/i,
  /cuối cùng/i,
  /hoá ra|hóa ra|thì ra/i,
  /mới (biết|hay|nhận ra)/i,
  /sự thật (là|hoá ra|hóa ra)/i,
  /được tha thứ/i,
  /nhận (lấy )?quả báo|trả giá/i,
  /bị (bắt|trừng phạt|vạch trần)/i,
];
const EPISODE_NUMBER = /\b(tập|phần|chương)\s*\d+/i;
const MEDICAL_HEADLINE = /ung thư|bệnh viện|viện phí|nhập viện|chẩn đoán|di căn|suy thận|u não|đột quỵ|nằm viện/i;
/** Kết bằng câu hỏi về đồ vật: được phép nhưng không được là lựa chọn mặc định (xoay vòng đuôi cảm xúc). */
const OBJECT_QUESTION_TAIL = /(có gì|là của ai|là gì|của ai)\s*\??\s*$/i;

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
  if (OUTCOME_REVEAL.some((re) => re.test(t))) problems.push("lộ kết quả");
  if (EPISODE_NUMBER.test(t)) problems.push("có số tập");
  if (MEDICAL_HEADLINE.test(titleHook(t))) problems.push("bệnh tật làm vế đầu");
  if (OBJECT_QUESTION_TAIL.test(t)) problems.push("kết bằng câu hỏi đồ vật");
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
