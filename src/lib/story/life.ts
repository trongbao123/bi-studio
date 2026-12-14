// Thể loại "Chuyện đời" (kênh Chuyện Đời Lắng Đọng): mỗi chương là MỘT câu chuyện độc lập trọn vẹn ~1 tiếng (~11.000 từ) cho khán giả
// chủ yếu là phụ nữ 25–45 (số 28 ngày: nữ 25–34 đứng đầu) và cả người lớn tuổi — gia đình, hôn nhân, tình cha mẹ, nhân quả. Khác hẳn tiên hiệp: không bàn tay vàng, không cảnh giới, không cliffhanger.
// Mọi nhánh "nếu là chuyện đời" trong prompt viết/meta/ảnh đọc từ file này.
import type { Chapter, Series } from "@/db/schema";
import type { OpeningCheck } from "./editor";
import { LIFE_ANTI_TEMPLATE_RULE, LIFE_NARRATOR_ROLE_RULE, lifeAvoidBlock, type LifeAvoid } from "./life-anti-template";
import { LIFE_ACTS, LIFE_CLIMAX_MECHANISMS, LIFE_CONFLICT_FIELDS, LIFE_CONTENT_GROUPS, LIFE_DIRECTION_BRIEF, LIFE_RELIC_MAX_SHARE, LIFE_STYLE_COMPACT, LIFE_STYLE_MASTER, LIFE_WRITER_DIRECTION, lifeActLines } from "./life-direction";
import { CLIMAX_LINE_LABEL, GROUP_LINE_LABEL, lifeRotationBlock } from "./life-rotation";
import { LIFE_PROMISE_LINE_LABEL, LIFE_THUMB_LINE_LABEL, lifePromiseBlock, lifePromiseOf } from "./life-promise";
import { LIFE_TITLE_RULE } from "./life-title";
import { LIFE_THUMB_PROMPT_B, LIFE_THUMB_TEXT_RULE } from "./life-thumb";

export { LIFE_ACTS, LIFE_TITLE_RULE, LIFE_THUMB_TEXT_RULE };

export const LIFE_GENRE = "Chuyện đời";
export const isLifeStory = (s: Pick<Series, "genre"> | null | undefined) => s?.genre === LIFE_GENRE;

/**
 * Chủ kênh 18/11/2026: bản 10–14 phút "ngắn quá không ăn thua" → một truyện liền mạch ≥ 1 tiếng, không chia chương.
 * Đo #68/#69 (ivoi, tốc độ gốc): ~177 từ/phút. 17.000 từ ≈ 96 phút (lượt KẾT luôn ≥ 3.000 từ nên tối thiểu ~15.800 từ ≈ 89 phút); bản đang dùng là LIFE_AB_WORDS[60].
 */
export const LIFE_TARGET_WORDS = 17000;
/**
 * Độ dài truyện chuyện đời. A/B 60/90 (1/12/2026) đã CHỐT 60 phút (10/12/2026): xem TB kẹt ~8,5 phút dù 60 hay 90
 * → bản 90 chỉ kéo tỷ lệ giữ chân xuống; 60 phút vẫn đủ dài cho quảng cáo giữa video. Ghi vào meta.lengthVariant.
 */
export const LIFE_AB_WORDS = { 90: 17000, 60: 11000 } as const;
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- giữ chữ ký cũ cho nơi gọi (meta.lengthVariant)
export const lifeLengthVariant = (_chapterNumber: number): 60 | 90 => 60;
export const lifeTargetWords = (chapterNumber: number) => LIFE_AB_WORDS[lifeLengthVariant(chapterNumber)];
export const LIFE_TURNS_TARGET = 16;

/** Số phút nghe ước tính để ghi vào prompt (~177 từ/phút). */
export const lifeMinutes = (words: number) => Math.round(words / 177 / 5) * 5;
/** Mỗi lượt gọi AI viết ~1/4 truyện 11.000 từ (lượt dài hơn AI hay tóm tắt, lặp, kết sớm): ranh lượt rơi vào giữa hồi 2, 3, 4 và hết ở hồi 5 — lệch ranh hồi (10/25/25/25/15%) không quá ~1.000 từ. */
export const LIFE_PART_WORDS = 2750;

/**
 * Kiểu kết — xoay vòng (lệch nhịp với kiểu mở). 12/12/2026: 22/28 truyện kết cùng đoạn "các bạn đã từng ở vị trí của ai… kể ở phần bình luận"
 * → không kiểu kết nào ép câu mời bình luận; `LIFE_ENDING_CTA_RULE` cho phép CTA nếu gắn với tình huống riêng của truyện.
 */
export const LIFE_ENDINGS = [
  "KẾT NHÂN QUẢ: '… năm sau' khép số phận từng người theo nhân quả bằng hành động cụ thể (người sai thay đổi hoặc trả giá), không bỏ lửng ai; dừng ở một hành động, không cần câu hỏi chốt.",
  "KẾT VÒNG TRÒN: quay lại đúng hình ảnh/đồ vật/câu nói ở mở đầu nhưng giờ mang nghĩa ngược lại; vài câu của tôi nói với người nghe.",
  "KẾT LÁ THƯ / LỜI NHẮN: khép bằng một lá thư, tin nhắn hay lời dặn (của tôi hoặc của người trong truyện) đọc nguyên văn, rồi một câu ngắn của tôi.",
  "KẾT LẶNG: không tổng kết; dừng ở một cảnh nhỏ đời thường sau tất cả (bữa cơm, ấm trà, đứa cháu gọi), để người nghe tự thấm.",
];

/** Luật CTA cuối truyện, nối sau kiểu kết: không bắt buộc, nếu có thì riêng của truyện này. */
export const LIFE_ENDING_CTA_RULE =
  "Lời mời bình luận không bắt buộc: kết bằng một cảnh nhỏ cũng được. Nếu có mời thì phải gắn với tình huống riêng của truyện này (một hành động, đồ vật, câu nói trong truyện); CẤM câu mời chung dùng được cho mọi truyện (kiểu 'các bạn đã từng ở vị trí của ai…').";

/** Kiểu kết của truyện số `n` (xoay vòng) kèm luật CTA. */
export const lifeEnding = (n: number) => `${LIFE_ENDINGS[(((n + 1) % LIFE_ENDINGS.length) + LIFE_ENDINGS.length) % LIFE_ENDINGS.length]} ${LIFE_ENDING_CTA_RULE}`;

/** Hệ số trên LIFE_PART_WORDS: phần còn thiếu không quá ngần này lượt thì lượt viết tiếp là lượt kết. */
const LIFE_FINAL_PART_MARGIN = 1.4;
/** Lượt viết tiếp này là lượt CUỐI (viết nốt tới KẾT) khi phần còn thiếu vừa một lượt dài — viết xong là truyện đã kết. */
export const lifeIsFinalPart = (written: number, target = LIFE_TARGET_WORDS) => target - written <= Math.round(LIFE_PART_WORDS * LIFE_FINAL_PART_MARGIN);

/**
 * Luật phần mở đầu THÂN truyện chuyện đời — biên tập viên AI (editor.ts) chấm ~450 từ đầu, lint máy kiểm biến cố trong 1300 ký tự đầu (C2).
 * Quyết định chủ kênh 14/12/2026 thay quyết định 8/12 ("40 giây đầu phải là cảnh tiêu đề hứa"): video mở bằng TEASER 20–30 giây trích nguyên văn
 * từ thân + câu nối do bước hậu kỳ gắn (life-teaser-step.ts), nên thân không bị đòi mở bằng cảnh tiêu đề hứa; video #8 mở 1300 ký tự tả kho rơm,
 * xe đạp, bữa cơm (không biến cố) mà AI chấm vẫn cho qua → luật chuyển sang "có biến cố ngay trong phần đầu", do máy chặn.
 */
export const LIFE_OPENING_WORDS = 450;
export const LIFE_OPENING_RULES = [
  "Mở thẳng vào một cảnh đang xảy ra, kể bằng cảnh (hành động, thoại, chi tiết cụ thể) — không mở bằng lý lịch (tên, tuổi, quê, nghề kể một mạch), không chào hỏi, không giới thiệu kênh, không mẹo câu thoại sốc đứng trơ trọi. Trong 1300 ký tự đầu phải có ít nhất một biến cố làm tình thế đổi (xung đột, lộ ra điều chưa biết, quyết định, người mới xuất hiện), không chỉ tả cảnh hay bối cảnh. Cảnh mà lời hứa của tiêu đề nói tới diễn thành cảnh đầy đủ ở chỗ của nó trong thân, không cần dồn vào phần mở.",
];

/**
 * Luật Critic chấm CẢ kịch bản chuyện đời (~17.000 từ): luật mở đầu chỉ áp cho ~450 từ đầu, cộng luật thân truyện
 * — trước đây Critic chỉ có luật mở đầu nên đoạn giữa lê thê, lặp ý, kết hụt không bị bắt.
 */
export const LIFE_SCRIPT_RULES = [
  ...LIFE_OPENING_RULES.map((rule) => `[Chỉ áp cho ~${LIFE_OPENING_WORDS} từ đầu] ${rule}`),
  `Thân truyện có khoảng ${LIFE_TURNS_TARGET} sự việc mới làm tình thế đổi; không kể lể lặp ý, lặp câu, lặp hình ảnh.`,
  "Kết truyện trả lời đúng lời hứa của tiêu đề, có khoảnh khắc cảm xúc cao điểm diễn bằng cảnh; không giảng đạo.",
  "Giữ đúng một ngôi kể (theo dòng 'Người kể' của dàn ý) từ đầu tới cuối.",
];

/** Biên tập viên AI cho chuyện đời: chấm 450 từ đầu theo LIFE_OPENING_RULES. */
export const LIFE_OPENING_CHECK: OpeningCheck = {
  rules: LIFE_OPENING_RULES,
  openingWords: LIFE_OPENING_WORDS,
  revisionStyle: LIFE_STYLE_MASTER,
  editor: "Bạn là biên tập viên kênh truyện audio chuyện đời cho khán giả chủ yếu nữ 25–45 tuổi (và người lớn tuổi hơn) trên YouTube. Video đã mở bằng đoạn trích cao trào; sau câu nối, người nghe thoát nếu phần đầu truyện chỉ tả cảnh hay kể lý lịch mà chưa có việc gì xảy ra. Bạn chấm xem đoạn mở của thân có vào cảnh đang diễn ra và có biến cố trong 1300 ký tự đầu không — KHÔNG đòi mẹo câu sốc, văn kể tự nhiên là tốt.",
};

/**
 * Yêu cầu viết của kênh — GỌN có chủ đích (8/12/2026): bộ ~20 luật công thức giữ chân làm văn gồng; model viết (Gemini Neon)
 * tự kể hay khi chỉ có dàn ý + vài yêu cầu cốt lõi. Đừng nhồi lại luật nhịp từng giây ở đây.
 */
export const lifePacing = (targetWords: number) => [
  LIFE_OPENING_RULES[0],
  `Dựng cảnh bằng chi tiết đời thường có âm thanh, mùi vị. Mỗi ~${Math.round(targetWords / LIFE_TURNS_TARGET)} từ có một sự việc làm tình thế đổi (leo thang, quyết định, lộ sự thật, mất mát, người mới hoặc đảo chiều), không lặp lại nỗi đau cũ bằng lời khác.`,
  "Kết trả lời lời hứa của tiêu đề bằng chi tiết nhỏ cụ thể.",
  "Đúng một lần cuối phần đầu truyện, mời ở lại và đăng ký kênh bằng 1–2 câu gắn với chuyện; không xin like, bấm chuông.",
];

export function lifeWriterSystem(s: Pick<Series, "style" | "targetWords">) {
  return `Viết truyện audio chuyện đời Việt Nam cho YouTube, chủ yếu cho phụ nữ 25–45 và người nghe 45–60 tuổi: gia đình, hôn nhân, nhân quả, bước ngoặt trung niên. ${LIFE_WRITER_DIRECTION}
HOÀN TOÀN HƯ CẤU: không nhận là chuyện thật, không dùng tên người, địa chỉ, công ty hay bệnh viện có thật.
- ${lifePacing(s.targetWords).join("\n- ")}
- Giữ ngôi kể theo dòng "Người kể" của dàn ý (xưng "tôi" hoặc ngôi thứ ba). Xưng hô đúng vai, tuổi và vùng miền.
- Bối cảnh Việt Nam hiện nay: bữa cơm, tiền chợ, xe máy, căn nhà cấp bốn, tin nhắn Zalo, bến xe. Thoại chiếm khoảng 1/3. Tối đa 8 nhân vật có tên Việt bình thường. Tránh lặp hình ảnh.
- Không bạo lực ghê rợn, tình dục, xúc phạm vùng miền/tôn giáo; kẻ sai có quyền hối hận.
- Không ký hiệu, chú thích, markdown, tiêu đề phụ. Mỗi chương trọn một truyện riêng, không nhắc truyện khác hay để "còn tiếp", KHÔNG cliffhanger ở cuối truyện; có thể móc câu giữa các hồi.
VĂN PHONG:
${LIFE_STYLE_COMPACT}
Giọng văn của kênh: ${s.style || LIFE_STYLE}.`;
}

/** Dòng lập kế hoạch của lượt đầu khi CHƯA có hồ sơ truyện (giữ nguyên văn): Writer tự lên 5 hồi trong đầu. */
const LIFE_SELF_PLAN_LINE =
  "Trước khi viết, tự lên (trong đầu, KHÔNG in ra) cả 5 hồi chi tiết: xung đột chính và người gây hại là ai, các lần đối đầu leo thang ra sao, bước ngoặt là gì, gieo điều gì ở đâu, mỗi hồi những sự việc mới nào — để các lượt sau đi tiếp không lệch.";
/** Khi đã có hồ sơ truyện, kế hoạch 5 hồi nằm sẵn trong hồ sơ. */
const LIFE_BIBLE_PLAN_LINE = "Viết đi theo 5 hồi trong hồ sơ truyện: gieo manh mối đúng hồi đã định, giữ bí mật tới đúng hồi lộ, không in kế hoạch ra.";

/**
 * Dặn writer về lời hứa khoá (AC-2): diễn cảnh lời hứa thành cảnh đầy đủ trong thân; KHÔNG tự viết teaser — cao trào chưa tồn tại ở lượt đầu nên
 * không kiểm máy được "teaser có thật trong thân"; bước hậu kỳ chọn nguyên văn đoạn căng nhất từ thân đã xong (life-teaser-step.ts).
 */
const LIFE_PROMISE_WRITER_RULE =
  "Cảnh tiêu đề hứa phải được diễn thành CẢNH ĐẦY ĐỦ (có thoại, hành động, chi tiết cụ thể) ở đúng chỗ của nó trong thân truyện; không tóm tắt cảnh ấy, không để dành làm đoạn dẫn. KHÔNG tự viết teaser, không trích trước cảnh cao trào ở đầu truyện, không viết câu nối kiểu 'để hiểu vì sao…' — bước hậu kỳ sẽ tự chọn đoạn trích từ thân khi truyện đã viết xong.";

/** Khối hồ sơ truyện trong prompt Writer: dữ kiện đã chốt cho truyện này, không phải thêm luật viết. */
const lifeBibleBlock = (bibleText: string) =>
  `HỒ SƠ TRUYỆN (dữ kiện đã chốt cho truyện này — chỉ là hồ sơ, không phải yêu cầu; không in ra, không nhắc tới "hồ sơ"):\n${bibleText}`;

/**
 * Prompt viết truyện đời (lượt đầu = HỒI 1). `avoid`: đồ vật + câu mở đầu các truyện gần đây (service đọc DB) — có thì thêm khối "KHÔNG DÙNG LẠI".
 * `bibleText`: hồ sơ truyện đã dựng thành chữ (`lifeBibleText`) — có thì thêm khối "HỒ SƠ TRUYỆN" và Writer đi theo 5 hồi trong hồ sơ; không có thì prompt như cũ.
 * Thuần: cùng đầu vào cho cùng prompt.
 */
export function lifeChapterPrompt(s: Series, chapter: Chapter, avoid?: LifeAvoid, bibleText?: string) {
  const avoidBlock = lifeAvoidBlock(avoid);
  const system = lifeWriterSystem(s);
  const prompt = `Kênh: ${s.title}
Định hướng kênh:
${s.bible.slice(0, 2000)}

Viết trọn câu chuyện: "${chapter.title}".
Cốt truyện / cảm xúc chính:
${chapter.outline}

${lifePromiseBlock(lifePromiseOf(chapter))}
${LIFE_PROMISE_WRITER_RULE}
${bibleText ? `\n${lifeBibleBlock(bibleText)}\n` : ""}
KIỂU KẾT của truyện này: ${lifeEnding(chapter.number)}
${LIFE_NARRATOR_ROLE_RULE}
${LIFE_ANTI_TEMPLATE_RULE}${avoidBlock ? `\n${avoidBlock}` : ""}

Cả truyện khoảng ${s.targetWords} từ (≈ ${lifeMinutes(s.targetWords)} phút nghe), MỘT mạch liền, không chia chương, không tiêu đề phụ. Truyện viết theo nhiều lượt, mỗi lượt ~${LIFE_PART_WORDS} từ (hồi là khung nhịp và tỷ lệ độ dài — nội dung đi theo cốt truyện riêng ở trên):
${lifeActLines(s.targetWords).map((a) => `- ${a}`).join("\n")}

Lượt ĐẦU (lượt này nếu chưa có phần đã viết) CHỈ viết HỒI 1 rồi vào HỒI 2 (khoảng ${LIFE_PART_WORDS} từ, 3–4 cảnh có thoại; mở thẳng vào một cảnh đang xảy ra và có biến cố trong 1300 ký tự đầu, kể tự nhiên bằng cảnh), dừng ở chỗ tình thế còn dở — CHƯA kết truyện, không tóm tắt. Chỉ trả về nội dung truyện, không lặp tiêu đề, không ghi "Hồi 1", không lời bình.
${bibleText ? LIFE_BIBLE_PLAN_LINE : LIFE_SELF_PLAN_LINE}`;

  return { system, prompt };
}

/** Viết tiếp hồi kế: AI tự nhìn phần đã viết để đi tiếp hồi đang dở; lượt cuối (chốt theo số từ còn thiếu) viết nốt tới KẾT. */
export function lifeContinueTask(written: number, target = LIFE_TARGET_WORDS) {
  const common = "Không lặp lại đoạn đã viết, không tóm tắt lại chuyện cũ, không ghi tên hồi; giữ đúng tên, tuổi, chi tiết đã có.";
  if (lifeIsFinalPart(written, target)) {
    const remaining = Math.max(target - written, LIFE_PART_WORDS);
    return `Đã viết ${written}/${target} từ. Viết TIẾP từ đúng chỗ dừng, thêm khoảng ${remaining} từ — đây là lượt CUỐI: viết nốt các hồi còn lại (chưa có bước ngoặt HỒI 4 thì viết cả bước ngoặt) rồi ${LIFE_ACTS[LIFE_ACTS.length - 1]} Truyện phải kết trọn vẹn trong lượt này. ${common}`;
  }
  return `Đã viết ${written}/${target} từ. Xem phần đã viết đang ở hồi nào, rồi viết TIẾP từ đúng chỗ dừng thêm khoảng ${LIFE_PART_WORDS} từ: đi tiếp hồi đang dở hoặc sang hồi kế (không nhảy cóc, không dồn nhiều hồi), có ít nhất một sự việc MỚI làm tình thế đổi hẳn. Dừng ở chỗ tình thế còn dở — CHƯA kết truyện. ${common}`;
}

/** Tín hiệu đưa vào prompt nghĩ đề tài: truyện cần tránh lặp + khối số liệu khán giả (`lifeAudienceBlock`). */
export type LifeOutlineSignals = { avoid?: LifeAvoid; audience?: string };

/** Truyện đã có của series; `outline` (nếu có) để đọc cơ chế cao trào và nhóm nội dung đã dùng. */
export type LifePreviousStory = Pick<Chapter, "number" | "title"> & Partial<Pick<Chapter, "outline">>;

/** Gợi ý giá trị dòng "Chữ thumbnail" trong prompt dàn ý: chữ cùng cặp vai vế với tiêu đề (video #8: tiêu đề vợ–chồng, thumbnail "mẹ ép tái hợp"). */
const LIFE_THUMB_LINE_HINT = "<2–4 từ IN HOA, chỉ dùng vai vế trong tiêu đề, không thêm vai ngoài tiêu đề>";

/** Dấu ngăn các lựa chọn trong khuôn dòng dàn ý của prompt. */
const CHOICE_SEPARATOR = " | ";
/** Các cơ chế cao trào hợp lệ, nối thành lựa chọn trong khuôn dòng dàn ý. */
const LIFE_CLIMAX_CHOICES = LIFE_CLIMAX_MECHANISMS.map((m) => m.label).join(CHOICE_SEPARATOR);
/** Các nhóm nội dung hợp lệ, nối thành lựa chọn trong khuôn dòng dàn ý. */
const LIFE_GROUP_CHOICES = LIFE_CONTENT_GROUPS.map((g) => g.label).join(CHOICE_SEPARATOR);

const CONFLICT_LINES = LIFE_CONFLICT_FIELDS.map((f) => `"${f.label}: <${f.hint}>"`).join(", ");

/** Hết cốt truyện đã lên sẵn: nghĩ thêm truyện mới theo định hướng LIFE_DIRECTION_BRIEF, luân phiên cơ chế/nhóm so với các truyện gần nhất. */
export function lifeOutlinePrompt(s: Series, previous: LifePreviousStory[], count: number, { avoid, audience = "" }: LifeOutlineSignals = {}) {
  const startAt = (previous.at(-1)?.number ?? 0) + 1;
  const avoidBlock = lifeAvoidBlock(avoid);
  const previousOutlines = previous.flatMap((c) => (c.outline ? [c.outline] : []));
  const system = lifeWriterSystem(s);
  const prompt = `Kênh: ${s.title}
Định hướng kênh:
${s.bible.slice(0, 2000)}

ĐỊNH HƯỚNG SÁNG TÁC (áp dụng cho mọi truyện):
- ${LIFE_DIRECTION_BRIEF}

Các truyện đã có (KHÔNG lặp lại cốt truyện hay tình huống chính):
${previous.map((c) => `- ${c.title}`).join("\n") || "(chưa có)"}
${avoidBlock ? `\n${avoidBlock}\n` : ""}
${lifeRotationBlock(previousOutlines)}
${audience ? `\n${audience}\n` : ""}
${LIFE_ANTI_TEMPLATE_RULE}

Nghĩ ${count} câu chuyện độc lập MỚI (số ${startAt}–${startAt + count - 1}), mỗi truyện xoay quanh MỘT người gây xung đột rõ ràng, dễ minh hoạ bằng ảnh, hợp người xem nữ 25–45 tuổi (vẫn gần gũi với người 45–60): ít nhất một nửa truyện có một người phụ nữ 25–45 (con dâu, con gái, người vợ) là người trong cuộc hoặc người kể; xen kẽ cảm xúc nhưng luôn có tức giận → giải toả. Mô-típ bí mật qua đồ vật/di vật/lá thư/nhật ký không quá ${Math.floor(count * LIFE_RELIC_MAX_SHARE)}/${count} truyện của lứa này (làm tròn xuống).
- Tình huống phải GIỐNG CHUYỆN NGOÀI ĐỜI người Việt hay gặp và có một khoảnh khắc khiến người nghe tức rồi hả dạ (lần đối đầu, nhân vật chính ra tay, kẻ sai chịu hậu quả, lấy lại phẩm giá).
- title: tiêu đề YouTube theo khuôn của kênh: ${LIFE_TITLE_RULE}
- ${LIFE_NARRATOR_ROLE_RULE} Ghi rõ ở đầu outline, MỖI ý một dòng: "Người kể: <vai>", ${CONFLICT_LINES}, "${CLIMAX_LINE_LABEL}: <một trong: ${LIFE_CLIMAX_CHOICES}>", "${GROUP_LINE_LABEL}: <một trong: ${LIFE_GROUP_CHOICES}>" (khác các truyện đã có, theo khối LUÂN PHIÊN), "${LIFE_PROMISE_LINE_LABEL}: <cảnh căng nhất mà tiêu đề hứa, 1 câu, có thật trong thân truyện>", "${LIFE_THUMB_LINE_LABEL}: ${LIFE_THUMB_LINE_HINT}".
- outline: sau các dòng trên là 7–9 gạch đầu dòng cho truyện ~1 tiếng (~11.000 từ): biến cố mở đầu (một CẢNH ĐANG DIỄN RA có thoại, không phải tiểu sử), nhân vật chính và điều có nguy cơ mất, 4–5 lần đối đầu leo thang (mỗi lần đổi ít nhất một yếu tố; trong ~1.800 từ đầu có ít nhất 2 sự việc), hành động của nhân vật chính tạo bước ngoặt, cao trào theo cơ chế đã ghi, nhân quả và giải toả; dòng cuối "Cảm xúc chính: …".`;

  return { system, prompt };
}

export const LIFE_STYLE =
  "Kể ngôi thứ nhất (nhân vật chính xưng 'tôi', như tâm sự với người nghe), chậm rãi, ấm; thoại ngắn, chi tiết đời thường; cảm xúc qua ký ức và hành động, không sến";

export const LIFE_VOICE_STYLE = "giọng nam trung niên trầm ấm, kể chuyện đời chậm rãi, ngắt nghỉ tự nhiên, lắng xuống ở đoạn xúc động";
/** Người kể là người già từng trải: Algenib (Google mô tả "Gravelly" — khàn, có tuổi). Charon nghe trẻ, kiểu đọc tin. */
export const LIFE_TTS_VOICE = "Algenib";
/** Bà mẹ / người vợ có tuổi: Gacrux (Google mô tả "Mature"). Sulafat nghe như phụ nữ trẻ. */
export const LIFE_TTS_VOICE_FEMALE = "Gacrux";

/**
 * Truyện kể ngôi "tôi": đoán giới tính người kể từ cách gọi bạn đời ("chồng tôi" → nữ, "vợ tôi" → nam).
 * Không rõ thì giọng nam mặc định.
 */
export function lifeVoice(content: string, title = "") {
  // Tiêu đề chủ kênh đặt nói thẳng vai người kể ("Bà Mẹ", "Người Vợ", "Người Cha") — tin tiêu đề trước nội dung.
  const t = title.normalize("NFC").toLowerCase();
  const femaleTitle = /bà mẹ|người mẹ|người vợ|con dâu|mẹ chồng|bà lão|người phụ nữ|cô gái|người con gái/.test(t);
  const maleTitle = /người cha|người bố|người chồng|người đàn ông|ông lão|chàng trai/.test(t);
  if (femaleTitle !== maleTitle) return femaleTitle ? LIFE_TTS_VOICE_FEMALE : LIFE_TTS_VOICE;
  const count = (re: RegExp) => (content.match(re) ?? []).length;
  const female = count(/chồng tôi|tôi là mẹ|bà mẹ như tôi|tôi làm dâu|mẹ chồng tôi|người làm mẹ|đứa con tôi đẻ|tôi mang nặng đẻ đau|tôi sinh thằng|tôi sinh con|tôi đi lấy chồng|làm vợ/gi);
  const male = count(/vợ tôi|tôi là bố|tôi là cha|bố vợ tôi|mẹ vợ tôi|người làm cha|tôi lấy vợ/gi);
  return female > male ? LIFE_TTS_VOICE_FEMALE : LIFE_TTS_VOICE;
}

/**
 * Giọng người kể chuyện đời (speech_metadata.style — không bị đọc thành tiếng). KHÔNG "slowly": bản #66 bị đọc
 * ~150 âm tiết/phút nghe lê thê; cảm xúc nằm ở độ ấm/nghẹn, không ở tốc độ.
 */
export const LIFE_NARRATOR_STYLE =
  "an elderly Vietnamese person in their sixties who has lived through hardship, slowly recalling their own life to a grandchild: aged, weathered, slightly husky voice, calm and wise, " +
  "voice softens and chokes up at painful memories; when quoting other people's lines, change tone naturally like real speech (a child's pleading, a harsh word, a sigh) instead of reading them flat; " +
  "natural conversational rhythm, never theatrical, never robotic";

/** Tăng nhẹ tốc độ (giữ cao độ) — đo #66: ~150 âm tiết/phút ở tốc độ gốc, ×1,1 ≈ 165–170, vẫn chậm rãi kể chuyện. */
export const LIFE_TEMPO = 1.1;

export const LIFE_BIBLE = `Kênh truyện audio "chuyện đời" — mỗi video là MỘT câu chuyện độc lập trọn vẹn khoảng 1 tiếng (~11.000 từ), kể liền mạch không chia chương, nhân vật mới mỗi truyện.
Khán giả: người Việt, chủ yếu phụ nữ 25–45 tuổi (vợ, con dâu, con gái, người làm mẹ; YouTube 28 ngày: nữ 25–34 đứng đầu), người 45–60 tuổi vẫn nghe nhiều; nghe khi nấu cơm, lái xe, trước giờ ngủ; thích chuyện gia đình, tình thân, hôn nhân, nhân quả, sự tử tế.
Đề tài chính: cha mẹ già bị con cái/con dâu đối xử tệ; mẹ chồng – nàng dâu; phản bội và bí mật trong hôn nhân; anh em tranh chấp tài sản; bắt đầu lại ở tuổi trung niên; thỉnh thoảng bí mật gia đình hé lộ sau nhiều năm.
Bối cảnh: Việt Nam hiện nay, thành phố và nông thôn; đời sống cụ thể (chợ, xe máy, nhà cấp bốn, tiền lương, tin nhắn Zalo).
Mọi truyện là HƯ CẤU, không trình bày như sự kiện có thật.
Tông giọng: chân thật, có xung đột và nhân quả, người nghe tức rồi hả dạ; có xót thương nhưng không bi luỵ, luôn để lại hy vọng hoặc sự thức tỉnh; không giảng đạo lý.`;

export const LIFE_PREMISE =
  "Những câu chuyện đời độc lập về tình cha mẹ, con cái, hôn nhân và những biến cố tuổi trung niên — mỗi video một truyện dài ~1 tiếng trọn vẹn, mở bằng biến cố, kết bằng cảm xúc.";

/** 10 truyện thử nghiệm đầu tiên (chủ kênh lên kế hoạch 17/11/2026) — thứ tự đăng = thứ tự ở đây, truyện 1 làm trước. */
export const LIFE_PILOT: { title: string; emotion: string; plot: string }[] = [
  { title: "Nuôi 3 Con Khôn Lớn, Đến Tuổi 55 Bà Mẹ Không Còn Nơi Để Về", emotion: "Xót xa, bất công", plot: "Người mẹ goá tần tảo nuôi 3 con ăn học thành đạt, bán cả nhà để lo cho con; về già lần lượt bị các con đùn đẩy, không nhà nào chịu nhận." },
  { title: "Sau 20 Năm Chung Sống, Người Vợ Phát Hiện Bí Mật Trong Điện Thoại Chồng", emotion: "Phản bội, bất ngờ", plot: "Người vợ vô tình đọc được tin nhắn trong điện thoại chồng sau 20 năm hôn nhân; sự thật phía sau không giống điều chị nghĩ." },
  { title: "Bị Con Dâu Đuổi Ra Khỏi Nhà, Bà Mẹ Chồng Âm Thầm Rời Đi", emotion: "Uất ức, tò mò", plot: "Bà mẹ chồng bị con dâu đuổi khỏi chính căn nhà bà gây dựng; bà lặng lẽ rời đi, mang theo một điều cả nhà không ai biết." },
  { title: "Người Cha Nghèo Đến Dự Đám Cưới Con Gái, Nhưng Không Ai Cho Ông Vào", emotion: "Tủi thân, tình cha", plot: "Người cha nghèo từ quê lên dự đám cưới con gái ở thành phố, bị chặn ngoài cổng vì quần áo lam lũ; con gái phải chọn." },
  { title: "Nhặt Được Chiếc Ví Có 200 Triệu, Người Phụ Nữ Bán Rau Đưa Ra Một Quyết Định", emotion: "Tử tế, ấm lòng", plot: "Người phụ nữ bán rau đang cần tiền chữa bệnh cho con nhặt được chiếc ví 200 triệu; quyết định của chị thay đổi cuộc đời hai gia đình." },
  { title: "Chồng Vừa Mất, Người Vợ Mới Biết Ông Đã Giấu Mình Một Chuyện Suốt 30 Năm", emotion: "Tiếc nuối, xúc động", plot: "Sau đám tang chồng, người vợ phát hiện ông đã âm thầm giữ một bí mật suốt 30 năm — một bí mật vì bà." },
  { title: "Hai Anh Em Tranh Nhau Mảnh Đất, Đến Khi Mẹ Mất Mới Mở Lá Thư Cuối Cùng", emotion: "Day dứt, thức tỉnh", plot: "Hai anh em từ mặt nhau vì mảnh đất hương hoả; ngày mẹ mất họ mới mở lá thư bà để lại." },
  { title: "Bỏ Vợ Nghèo Để Lấy Người Giàu, 10 Năm Sau Người Đàn Ông Trở Về", emotion: "Hối hận, nhân quả", plot: "Người đàn ông bỏ vợ con nghèo khó để cưới con gái nhà giàu; 10 năm sau trắng tay, anh trở về làng cũ." },
  { title: "Bà Lão Ngày Nào Cũng Đặt Hai Suất Cơm, Sự Thật Khiến Chủ Quán Lặng Người", emotion: "Bí ẩn, cảm động", plot: "Một bà lão ngày nào cũng ghé quán cơm bình dân đặt hai suất nhưng chỉ ăn một; chủ quán tò mò tìm hiểu và lặng người trước sự thật." },
  { title: "Tuổi 48 Bị Chồng Bỏ Rơi, Người Phụ Nữ Quyết Định Bắt Đầu Lại", emotion: "Hy vọng, truyền cảm hứng", plot: "Bị chồng bỏ ở tuổi 48, tay trắng và bị chê già, người phụ nữ học lại từ đầu và dựng lại cuộc đời mình." },
];

export const pilotOutline = (p: (typeof LIFE_PILOT)[number]) => `- ${p.plot}\n- Phát triển thành truyện dài ~1 tiếng trọn vẹn theo 5 hồi của kênh: biến cố mở đầu → tổn thương leo thang → chạm đáy và con đường mới → bước ngoặt → kết lắng đọng.\nCảm xúc chính: ${p.emotion}`;

// ── Ảnh / meta cho render ──────────────────────────────────────────────────────────────────────────────

/** Ảnh minh hoạ: điện ảnh chân thực, người Việt trung niên, ánh sáng ấm — khác hẳn donghua tiên hiệp. */
export const LIFE_ART_STYLE =
  "cinematic film still, realistic photography style, contemporary Vietnam everyday life, Vietnamese people, expressive middle-aged faces with natural skin texture, modest homes, markets, alleys, rural villages, warm soft natural light, gentle melancholic mood, shallow depth of field, 35mm lens, color graded, ultra detailed, no text, no watermark, no nudity";

export const LIFE_META_SYSTEM = "Bạn là chuyên gia YouTube kênh truyện audio chuyện đời / gia đình Việt Nam cho khán giả nữ 25–45 tuổi là chính, tối ưu CTR và retention.";

export const LIFE_THUMB_PROMPT = LIFE_THUMB_PROMPT_B;

export const LIFE_LOOK_RULE =
  "Contemporary Vietnam: everyday modern clothes (áo bà ba, plain shirt, cardigan, work clothes…) — nothing ancient, no hanfu, no fantasy.";

export const LIFE_SCENES_SYSTEM = "You write prompts for an image model illustrating a realistic contemporary Vietnamese family-drama audio story.";

/** Ít ảnh hơn tiên hiệp: chuyện đời ít hành động. Truyện ~96 phút: 1 ảnh ~75 giây ≈ 77 ảnh (ảnh GPT có hạn lượt — đã vẽ thì cache). */
export const LIFE_IMAGE_SECONDS = 75;
export const LIFE_MAX_IMAGES = 80;

/** Từ khóa gốc nghiên cứu vidIQ. */
export const LIFE_SEEDS = ["chuyện đời", "truyện audio cảm động", "câu chuyện cuộc sống"];
