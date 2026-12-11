// Thể loại "Chuyện đời" (kênh Chuyện Đời Lắng Đọng): mỗi chương là MỘT câu chuyện độc lập trọn vẹn ~1 tiếng (~11.000 từ) cho khán giả
// chủ yếu là phụ nữ 25–45 (số 28 ngày: nữ 25–34 đứng đầu) và cả người lớn tuổi — gia đình, hôn nhân, tình cha mẹ, nhân quả. Khác hẳn tiên hiệp: không bàn tay vàng, không cảnh giới, không cliffhanger.
// Mọi nhánh "nếu là chuyện đời" trong prompt viết/meta/ảnh đọc từ file này.
import type { Chapter, Series } from "@/db/schema";
import type { OpeningCheck } from "./editor";
import { LIFE_ANTI_TEMPLATE_RULE, LIFE_NARRATOR_ROLE_RULE, lifeAvoidBlock, type LifeAvoid } from "./life-anti-template";
import { lifeTitleCueLines, LIFE_TITLE_RULE } from "./life-title";
import { LIFE_THUMB_PROMPT_B, LIFE_THUMB_TEXT_RULE } from "./life-thumb";

export { LIFE_TITLE_RULE, LIFE_THUMB_TEXT_RULE };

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
/** Số phút nghe ước tính để ghi vào prompt (~177 từ/phút). */
export const lifeMinutes = (words: number) => Math.round(words / 177 / 5) * 5;
/** Mỗi lượt gọi AI viết ~1 hồi: lượt dài hơn AI hay tóm tắt, lặp, kết sớm. */
export const LIFE_PART_WORDS = 3000;

/**
 * 5 hồi của truyện ~1 tiếng (mỗi hồi ≈ 1–2 lượt viết). Truyện dài giữ người nghe bằng bậc thang biến cố + móc giữ chân cuối mỗi hồi,
 * không phải bằng kể chậm — mỗi hồi phải có ít nhất một sự việc MỚI làm tình thế đổi hẳn.
 */
// Chủ kênh 18/11/2026: "viết truyện 1 mẫu quá, mở đầu nào cũng y chang" → hồi chỉ là KHUNG NHỊP, nội dung đi theo cốt truyện
// riêng (không phải truyện nào cũng bị đuổi khỏi nhà rồi gặp người dưng); kết xoay vòng theo số truyện (LIFE_ENDINGS).
export const LIFE_ACTS = [
  "HỒI 1 — mở đầu và biến cố: mở thẳng vào cảnh biến cố mà tiêu đề hứa; qua cảnh và thoại người nghe hiểu nhân vật chính quý gì / đã đánh đổi gì, và biến cố đẩy họ vào thế có nguy cơ mất điều đó.",
  "HỒI 2 — leo thang: xung đột của CHÍNH cốt truyện này tăng 2–3 nấc qua các LẦN ĐỐI ĐẦU với người gây hại (bị làm đau, bị dồn ép rồi phản ứng, kẻ sai lấn tới, nghi ngờ lớn dần… tuỳ truyện), mỗi nấc một sự việc mới và một câu nói/khoảnh khắc khó quên; một tia hy vọng rồi vụt tắt.",
  "HỒI 3 — chạm đáy: tình thế tồi tệ nhất CỦA TRUYỆN NÀY (mất chỗ dựa, mất niềm tin, một quyết định đau đớn, một cuộc chia ly…), không lặp lại kiểu chạm đáy của truyện khác; gieo rõ điều sẽ lật ngược thế cờ (manh mối, bằng chứng, đồng minh hoặc quyết định nhân vật chính sắp đưa ra).",
  "HỒI 4 — bước ngoặt, nhân vật chính CHỦ ĐỘNG ra tay: tuỳ truyện là đối mặt trực tiếp người gây hại, nhân quả khiến kẻ sai trả giá, một quyết định dứt khoát lấy lại phẩm giá, hoặc sự thật lộ qua chi tiết đã gieo từ trước (không mặc định là bí mật hé lộ); cán cân đảo chiều, người có lỗi (có thể là chính nhân vật chính) phải đối diện.",
  "HỒI 5 — KẾT theo KIỂU KẾT được giao cho truyện này (không vội): màn đối mặt có chi tiết khiến người ta chết lặng, lời nói bình thản mà thấm, số phận từng người được khép rõ, rồi lời cuối với người nghe.",
];

/** Kiểu kết — xoay vòng (lệch nhịp với kiểu mở) để truyện không cùng một khuôn "một năm sau + câu hỏi". */
export const LIFE_ENDINGS = [
  "KẾT NHÂN QUẢ: '… năm sau' khép số phận từng người theo nhân quả bằng hành động cụ thể (người sai thay đổi hoặc trả giá), không bỏ lửng ai; câu cuối là câu hỏi mời người nghe kể chuyện của mình ở phần bình luận.",
  "KẾT VÒNG TRÒN: quay lại đúng hình ảnh/đồ vật/câu nói ở mở đầu nhưng giờ mang nghĩa ngược lại; vài câu tôi nói với người nghe; lời mời bình luận nhẹ nhàng, hỏi một điều cụ thể liên quan đồ vật/khoảnh khắc ấy.",
  "KẾT LÁ THƯ / LỜI NHẮN: khép bằng một lá thư, tin nhắn hay lời dặn (của tôi hoặc của người trong truyện) đọc nguyên văn, rồi một câu ngắn của tôi; lời mời người nghe để lại một câu muốn nói với người thân của họ.",
  "KẾT LẶNG: không tổng kết; dừng ở một cảnh nhỏ đời thường sau tất cả (bữa cơm, ấm trà, đứa cháu gọi), để người nghe tự thấm; một câu cuối hỏi người nghe đã từng ở vị trí của ai trong truyện.",
];

/** Kiểu kết của truyện số `n` (xoay vòng). */
export const lifeEnding = (n: number) => LIFE_ENDINGS[(((n + 1) % LIFE_ENDINGS.length) + LIFE_ENDINGS.length) % LIFE_ENDINGS.length];

/** Lượt viết tiếp này là lượt CUỐI (viết nốt tới KẾT) khi phần còn thiếu vừa một lượt dài — viết xong là truyện đã kết. */
export const lifeIsFinalPart = (written: number, target = LIFE_TARGET_WORDS) => target - written <= LIFE_PART_WORDS * 1.4;

/**
 * Luật phần mở đầu chuyện đời — biên tập viên AI (editor.ts) chấm ~450 từ đầu, không đạt thì viết lại phần mở.
 * 8/12/2026 chủ kênh chốt "gọn + giữ 1 luật mở đầu": bộ 7 luật móc câu (câu thoại sốc giây 0, cấm tả cảnh…) làm văn gồng
 * kể cả với Gemini Neon (A/B #10013). Giữ đúng điều số liệu chứng minh: 40 giây đầu phải là cảnh tiêu đề hứa, không lý lịch.
 */
export const LIFE_OPENING_WORDS = 450;
export const LIFE_OPENING_RULES = [
  "~120 từ đầu (40 giây đầu) đã ở TRONG cảnh biến cố mà tiêu đề hứa, đang xảy ra, kể bằng cảnh (hành động, thoại, chi tiết cụ thể) — không mở bằng lý lịch (tên, tuổi, quê, nghề kể một mạch), không chào hỏi, không giới thiệu kênh, không mẹo câu thoại sốc đứng trơ trọi.",
];

/**
 * Luật Critic chấm CẢ kịch bản chuyện đời (~17.000 từ): luật mở đầu chỉ áp cho ~450 từ đầu, cộng luật thân truyện
 * — trước đây Critic chỉ có luật mở đầu nên đoạn giữa lê thê, lặp ý, kết hụt không bị bắt.
 */
export const LIFE_SCRIPT_RULES = [
  ...LIFE_OPENING_RULES.map((rule) => `[Chỉ áp cho ~${LIFE_OPENING_WORDS} từ đầu] ${rule}`),
  "Thân truyện: mỗi ~1.500 từ (khoảng 8 phút nghe) có một sự việc MỚI làm tình thế đổi; không kể lể lặp ý, lặp câu, lặp hình ảnh.",
  "Kết truyện trả lời đúng lời hứa của tiêu đề, có khoảnh khắc cảm xúc cao điểm diễn bằng cảnh; không giảng đạo.",
  "Giữ đúng một ngôi kể (theo dòng 'Người kể' của dàn ý) từ đầu tới cuối.",
];

/** Biên tập viên AI cho chuyện đời: chấm 450 từ đầu theo LIFE_OPENING_RULES. */
export const LIFE_OPENING_CHECK: OpeningCheck = {
  rules: LIFE_OPENING_RULES,
  openingWords: LIFE_OPENING_WORDS,
  editor: "Bạn là biên tập viên kênh truyện audio chuyện đời cho khán giả chủ yếu nữ 25–45 tuổi (và người lớn tuổi hơn) trên YouTube. Người nghe bấm vào vì cảnh trong tiêu đề và thoát nếu 40 giây đầu kể lý lịch thay vì cho họ ở trong cảnh ấy. Bạn chấm xem đoạn mở có đưa người nghe vào cảnh tiêu đề hứa không — KHÔNG đòi mẹo câu sốc, văn kể tự nhiên là tốt.",
};

/**
 * Yêu cầu viết của kênh — GỌN có chủ đích (8/12/2026): bộ ~20 luật công thức giữ chân làm văn gồng; model viết (Gemini Neon)
 * tự kể hay khi chỉ có dàn ý + vài yêu cầu cốt lõi. Đừng nhồi lại luật nhịp từng giây ở đây.
 */
export const LIFE_PACING = [
  LIFE_OPENING_RULES[0],
  "Kể bằng CẢNH: hành động, thoại tự nhiên, chi tiết đời thường có mùi vị, âm thanh; suy nghĩ thật của nhân vật. Không tóm tắt kiểu 'bà hiểu, chỉ gật đầu'.",
  "Mỗi ~1.500 từ có một sự việc mới làm tình thế đổi (lần đối đầu leo thang, quyết định, lộ sự thật, mất mát, người mới); không lặp lại nỗi đau cũ bằng lời khác.",
  "Kết trả lời lời hứa của tiêu đề, khoảnh khắc vỡ òa dựng bằng chi tiết nhỏ cụ thể; không giảng đạo kiểu 'câu chuyện cho ta thấy'.",
  "Đúng MỘT lần, khoảng cuối phần đầu truyện, người kể nói 1–2 câu tự nhiên mời người nghe ở lại và đăng ký kênh, gắn với chuyện đang kể; không xin like, không 'bấm chuông'.",
];

const LIFE_WRITER_SYSTEM = `Bạn là người viết truyện audio "chuyện đời" tiếng Việt cho khán giả chủ yếu là phụ nữ 25–45 tuổi (vợ, con dâu, con gái, người làm mẹ), người 45–60 tuổi nghe cũng rất đông, trên YouTube: chuyện gia đình, tình cha mẹ – con cái, hôn nhân, mẹ chồng – nàng dâu, anh em tranh chấp, nhân quả, bước ngoặt tuổi trung niên. Mục tiêu số một: người nghe thấy bất công thì TỨC, muốn biết kẻ sai trả giá thế nào hoặc nhân vật chính lấy lại phẩm giá ra sao, rồi được giải toả — nghe hết không bỏ. Vẫn có xót thương nhưng không bi luỵ, không kể lể chậm; nhân vật chính hành động, đối đầu, quyết định, không chỉ chịu đựng hay đi khám phá bí mật.
Truyện HOÀN TOÀN HƯ CẤU: không trình bày như sự kiện có thật ("chuyện có thật", "vụ việc ở tỉnh X"), không dùng tên người thật, địa chỉ, công ty, bệnh viện có thật.
CÁCH KỂ:
- ${LIFE_PACING.join("\n- ")}
CÁCH VIẾT CHO TAI NGHE:
- Ngôi kể theo dòng "Người kể" của dàn ý (xưng "tôi" hoặc ngôi thứ ba), giữ nguyên cả truyện; xưng hô, gọi tên ("thằng Khoa", "con Linh"…) đúng giọng người Việt đúng tuổi nhân vật, đúng vùng miền của bối cảnh.
- Bối cảnh Việt Nam hiện nay, chi tiết đời thường cụ thể: bữa cơm, xe máy, tiền chợ, căn nhà cấp bốn, tin nhắn Zalo, bến xe. Xưng hô đúng vai vế.
- Thoại chiếm khoảng 1/3: ngắn, mỗi người một giọng. Câu ngắn ở chỗ đau, dễ đọc to. Không sến kiểu "nước mắt lăn dài trên gò má", không lặp cùng một hình ảnh.
- Mỗi truyện tối đa 8 nhân vật có tên, tên Việt bình thường.
- Không bạo lực ghê rợn, không tình dục, không xúc phạm vùng miền/tôn giáo; kẻ sai được quyền hối hận.
- Không ký hiệu, chú thích, markdown, tiêu đề phụ.
- Mỗi chương là một truyện trọn vẹn với nhân vật riêng — KHÔNG nhắc tới các truyện khác, KHÔNG "còn tiếp", KHÔNG cliffhanger ở cuối truyện (câu móc úp mở giữa các hồi trong truyện thì nên có).`;

export function lifeWriterSystem(s: Pick<Series, "style">) {
  return `${LIFE_WRITER_SYSTEM}\nGiọng văn của kênh: ${s.style || LIFE_STYLE}.`;
}

/** Dòng lập kế hoạch của lượt đầu khi CHƯA có hồ sơ truyện (giữ nguyên văn): Writer tự lên 5 hồi trong đầu. */
const LIFE_SELF_PLAN_LINE =
  "Trước khi viết, tự lên (trong đầu, KHÔNG in ra) cả 5 hồi chi tiết: xung đột chính và người gây hại là ai, các lần đối đầu leo thang ra sao, bước ngoặt là gì, gieo điều gì ở đâu, mỗi hồi những sự việc mới nào — để các lượt sau đi tiếp không lệch.";
/** Khi đã có hồ sơ truyện, kế hoạch 5 hồi nằm sẵn trong hồ sơ. */
const LIFE_BIBLE_PLAN_LINE = "Viết đi theo 5 hồi trong hồ sơ truyện: gieo manh mối đúng hồi đã định, giữ bí mật tới đúng hồi lộ, không in kế hoạch ra.";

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
  return {
    system: lifeWriterSystem(s),
    prompt: `Kênh: ${s.title}
Định hướng kênh:
${s.bible.slice(0, 2000)}

Viết trọn câu chuyện: "${chapter.title}".
Cốt truyện / cảm xúc chính:
${chapter.outline}
${bibleText ? `\n${lifeBibleBlock(bibleText)}\n` : ""}
KIỂU KẾT của truyện này: ${lifeEnding(chapter.number)}
${LIFE_NARRATOR_ROLE_RULE}
${LIFE_ANTI_TEMPLATE_RULE}${avoidBlock ? `\n${avoidBlock}` : ""}

Cả truyện khoảng ${s.targetWords} từ (≈ ${lifeMinutes(s.targetWords)} phút nghe), MỘT mạch liền, không chia chương, không tiêu đề phụ. Truyện viết theo nhiều lượt, mỗi lượt một hồi (hồi là khung nhịp — nội dung đi theo cốt truyện riêng ở trên):
${LIFE_ACTS.map((a) => `- ${a}`).join("\n")}

Lượt ĐẦU (lượt này nếu chưa có phần đã viết) CHỈ viết HỒI 1 (khoảng ${LIFE_PART_WORDS} từ, 3–4 cảnh có thoại; mở thẳng vào cảnh biến cố mà tiêu đề hứa, kể tự nhiên bằng cảnh), dừng ở chỗ tình thế còn dở — CHƯA kết truyện, không tóm tắt. Chỉ trả về nội dung truyện, không lặp tiêu đề, không ghi "Hồi 1", không lời bình.
${bibleText ? LIFE_BIBLE_PLAN_LINE : LIFE_SELF_PLAN_LINE}`,
  };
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

/** Hết cốt truyện đã lên sẵn: nghĩ thêm truyện mới cùng tinh thần, không trùng các truyện đã có. */
/** Tín hiệu đưa vào prompt nghĩ đề tài: truyện cần tránh lặp + khối số liệu khán giả (`lifeAudienceBlock`). */
export type LifeOutlineSignals = { avoid?: LifeAvoid; audience?: string };

export function lifeOutlinePrompt(s: Series, previous: Pick<Chapter, "number" | "title">[], count: number, { avoid, audience = "" }: LifeOutlineSignals = {}) {
  const startAt = (previous.at(-1)?.number ?? 0) + 1;
  const avoidBlock = lifeAvoidBlock(avoid);
  return {
    system: lifeWriterSystem(s),
    prompt: `Kênh: ${s.title}
Định hướng kênh:
${s.bible.slice(0, 2000)}

Các truyện đã có (KHÔNG lặp lại cốt truyện hay tình huống chính):
${previous.map((c) => `- ${c.title}`).join("\n") || "(chưa có)"}
${avoidBlock ? `\n${avoidBlock}\n` : ""}${audience ? `\n${audience}\n` : ""}
${LIFE_ANTI_TEMPLATE_RULE}

Nghĩ ${count} câu chuyện độc lập MỚI (số ${startAt}–${startAt + count - 1}), mỗi truyện xoay quanh MỘT người gây xung đột rõ ràng (con bất hiếu, con dâu, chồng/vợ phản bội, anh em tranh đất, nhà chồng…), dễ minh hoạ bằng ảnh, hợp người xem nữ 25–45 tuổi (vẫn gần gũi với người 45–60): ít nhất một nửa truyện có một người phụ nữ 25–45 (con dâu, con gái, người vợ) là người trong cuộc hoặc người kể; ưu tiên hai họ đề tài YouTube đã đẩy — cha/mẹ già bị con cái hoặc con dâu đuổi/bỏ rơi/đối xử tệ, vợ/chồng phát hiện phản bội/bí mật trong hôn nhân — và tránh truyện hy sinh âm thầm hay người tử tế nhặt của rơi (không có kẻ gây hại rõ); xen kẽ cảm xúc (xót xa, ấm lòng, hối hận, hy vọng).
- Tình huống phải GIỐNG CHUYỆN NGOÀI ĐỜI người Việt hay gặp (viện phí, Tết không về, cha mẹ già bị đẩy đi, chia đất, nợ nần, nhà chồng, đi xuất khẩu lao động…) và có một khoảnh khắc khiến người nghe bật khóc hoặc hả dạ (lần đối đầu, điều không kịp nói, kẻ sai trả giá, nhân vật chính lấy lại phẩm giá). Kiểu bí mật hé lộ qua đồ vật/di vật/lá thư sau khi người thân chết hoặc bệnh chỉ là MỘT lựa chọn: không quá 1/3 số truyện trong lứa này (làm tròn xuống), còn lại là xung đột chủ động có người gây hại.
- title: tiêu đề YouTube theo khuôn của kênh: ${LIFE_TITLE_RULE} Đuôi cảm xúc gợi ý — ${lifeTitleCueLines(startAt, count)}.
- ${LIFE_NARRATOR_ROLE_RULE} Ghi rõ ở dòng đầu outline: "Người kể: <vai>" và "Người gây xung đột: <ai, làm gì>" (khác các truyện đã có).
- outline: 7–9 gạch đầu dòng cho truyện ~1 tiếng (~11.000 từ): biến cố mở đầu (một CẢNH ĐANG DIỄN RA có thoại để mở truyện, không phải tiểu sử), nhân vật chính và điều có nguy cơ mất, 4–5 lần đối đầu/diễn biến leo thang (mỗi cái một sự việc mới, nhân vật chính hành động hoặc quyết định; trong ~1.800 từ đầu có ít nhất 2 sự việc), bước ngoặt nhân vật chính chủ động tạo ra, kết; dòng cuối "Cảm xúc chính: …".`,
  };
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
