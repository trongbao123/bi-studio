// Thể loại "Chuyện đời" (kênh Chuyện Đời Lắng Đọng): mỗi chương là MỘT câu chuyện độc lập trọn vẹn ~1 tiếng 30 cho khán giả
// trung niên — gia đình, hôn nhân, tình cha mẹ, nhân quả. Khác hẳn tiên hiệp: không bàn tay vàng, không cảnh giới, không cliffhanger.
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
 * Đo #68/#69 (ivoi, tốc độ gốc): ~177 từ/phút. 19/11/2026 chủ kênh muốn 1 tiếng 30: 17.000 từ ≈ 96 phút (lượt KẾT luôn ≥ 3.000 từ nên tối thiểu ~15.800 từ ≈ 89 phút).
 */
export const LIFE_TARGET_WORDS = 17000;
/**
 * Thử độ dài A/B (chủ kênh chọn 1/12/2026): truyện số LẺ ~90 phút (17.000 từ), số CHẴN ~60 phút (11.000 từ).
 * So thời gian xem trung bình (phút) + view/ngày D7 sau 6–8 video; bên nào hơn >20% thì chốt. Ghi nhánh vào meta.lengthVariant.
 */
export const LIFE_AB_WORDS = { 90: 17000, 60: 11000 } as const;
export const lifeLengthVariant = (chapterNumber: number): 60 | 90 => (Math.abs(chapterNumber) % 2 === 0 ? 60 : 90);
export const lifeTargetWords = (chapterNumber: number) => LIFE_AB_WORDS[lifeLengthVariant(chapterNumber)];
/** Số phút nghe ước tính để ghi vào prompt (~177 từ/phút). */
export const lifeMinutes = (words: number) => Math.round(words / 177 / 5) * 5;
/** Mỗi lượt gọi AI viết ~1 hồi: lượt dài hơn AI hay tóm tắt, lặp, kết sớm. */
export const LIFE_PART_WORDS = 3000;

/**
 * 5 hồi của truyện ~1 tiếng 30 (mỗi hồi ≈ 1–2 lượt viết). Truyện dài giữ người nghe bằng bậc thang biến cố + móc giữ chân cuối mỗi hồi,
 * không phải bằng kể chậm — mỗi hồi phải có ít nhất một sự việc MỚI làm tình thế đổi hẳn.
 */
// Chủ kênh 18/11/2026: "viết truyện 1 mẫu quá, mở đầu nào cũng y chang" → hồi chỉ là KHUNG NHỊP, nội dung đi theo cốt truyện
// riêng (không phải truyện nào cũng bị đuổi khỏi nhà rồi gặp người dưng); mở đầu/kết xoay vòng theo số truyện (LIFE_OPENINGS/ENDINGS).
export const LIFE_ACTS = [
  "HỒI 1 — mở đầu và biến cố: mở theo KIỂU MỞ ĐẦU được giao cho truyện này; dựng nhân vật, điều tôi quý nhất / đã đánh đổi nhiều nhất qua 2–3 ký ức cụ thể; biến cố đầu tiên đúng cốt truyện đẩy tôi vào thế có nguy cơ mất điều đó.",
  "HỒI 2 — leo thang: xung đột của CHÍNH cốt truyện này tăng 2–3 nấc (bị làm đau, nghi ngờ lớn dần, bị dồn ép, bí mật phình to… tuỳ truyện), mỗi nấc một sự việc mới và một câu nói/khoảnh khắc khó quên; một tia hy vọng rồi vụt tắt.",
  "HỒI 3 — chạm đáy: tình thế tồi tệ nhất CỦA TRUYỆN NÀY (mất chỗ dựa, mất niềm tin, một quyết định đau đớn, một cuộc chia ly…), không lặp lại kiểu chạm đáy của truyện khác; gieo rõ manh mối của sự thật sẽ lật ngược câu chuyện.",
  "HỒI 4 — bước ngoặt: sự thật bị giấu hé lộ dần qua một chi tiết cụ thể đã gieo từ trước, cán cân đảo chiều; người có lỗi (có thể là chính tôi) phải đối diện.",
  "HỒI 5 — KẾT theo KIỂU KẾT được giao cho truyện này (không vội): màn đối mặt có chi tiết khiến người ta chết lặng, lời nói bình thản mà thấm, số phận từng người được khép rõ, rồi lời cuối với người nghe.",
];

/**
 * Kiểu mở 20 giây đầu — xoay vòng theo số truyện để mỗi video mở một kiểu. Kiểu nào cũng: câu đầu tự hiểu khi nghe riêng,
 * trong ~80 từ người nghe biết tôi là ai, đang đau chuyện gì, và có một câu úp mở (KHÔNG nói lời giải).
 */
export const LIFE_OPENINGS = [
  // 28/11/2026: bỏ kiểu "TỰ GIỚI THIỆU: 'Tôi năm nay … tuổi'" — video mở như vậy rơi ~60% người xem trong 1–2 phút đầu (giữ chân 12,8%).
  // 1/12/2026: bỏ câu ví dụ nguyên văn — AI chép sang nhiều truyện; chỉ mô tả kiểu, câu chữ tự nghĩ theo cốt truyện. Mọi kiểu đều RỒI Ở LẠI trong cảnh
  // hiện tại (thoại hiện tại), không lùi về tiểu sử/quá khứ trước ~350 từ (xem LIFE_OPENING_RULES).
  "Mở bằng lời đe dọa trực tiếp làm người kể sắp mất một thứ cụ thể.",
  "Mở bằng lời từ chối ngắn và đau của một người thân.",
  "Mở bằng lời đối chất ngay lúc bí mật sắp vỡ, chưa kể lời giải.",
  "Mở bằng câu thoại về một món đồ chứa bí mật riêng của truyện.",
  "Mở bằng lời thú nhận khiến quan hệ giữa hai nhân vật thay đổi.",
  "Mở bằng lời nhân vật nhắc một con số hoặc khoản nợ mà người kia giấu.",
];

/** Kiểu kết — xoay vòng (lệch nhịp với kiểu mở) để truyện không cùng một khuôn "một năm sau + câu hỏi". */
export const LIFE_ENDINGS = [
  "KẾT NHÂN QUẢ: '… năm sau' khép số phận từng người theo nhân quả bằng hành động cụ thể (người sai thay đổi hoặc trả giá), không bỏ lửng ai; câu cuối là câu hỏi mời người nghe kể chuyện của mình ở phần bình luận.",
  "KẾT VÒNG TRÒN: quay lại đúng hình ảnh/đồ vật/câu nói ở mở đầu nhưng giờ mang nghĩa ngược lại; vài câu tôi nói với người nghe; lời mời bình luận nhẹ nhàng, hỏi một điều cụ thể liên quan đồ vật/khoảnh khắc ấy.",
  "KẾT LÁ THƯ / LỜI NHẮN: khép bằng một lá thư, tin nhắn hay lời dặn (của tôi hoặc của người trong truyện) đọc nguyên văn, rồi một câu ngắn của tôi; lời mời người nghe để lại một câu muốn nói với người thân của họ.",
  "KẾT LẶNG: không tổng kết; dừng ở một cảnh nhỏ đời thường sau tất cả (bữa cơm, ấm trà, đứa cháu gọi), để người nghe tự thấm; một câu cuối hỏi người nghe đã từng ở vị trí của ai trong truyện.",
];

/** Kiểu mở / kết của truyện số `n` (xoay vòng, kết lệch 1 nhịp so với mở). */
export const lifeOpening = (n: number) => LIFE_OPENINGS[((n % LIFE_OPENINGS.length) + LIFE_OPENINGS.length) % LIFE_OPENINGS.length];
export const lifeEnding = (n: number) => LIFE_ENDINGS[(((n + 1) % LIFE_ENDINGS.length) + LIFE_ENDINGS.length) % LIFE_ENDINGS.length];

/** Lượt viết tiếp này là lượt CUỐI (viết nốt tới KẾT) khi phần còn thiếu vừa một lượt dài — viết xong là truyện đã kết. */
export const lifeIsFinalPart = (written: number, target = LIFE_TARGET_WORDS) => target - written <= LIFE_PART_WORDS * 1.4;

/**
 * Luật phần mở đầu chuyện đời — biên tập viên AI (editor.ts) chấm ~450 từ đầu sau lượt viết đầu, không đạt thì viết lại phần mở.
 * 28/11/2026: video mở "Tôi năm nay năm mươi tám tuổi" mất ~60% người xem trong 1–2 phút đầu.
 * 1/12/2026 (audit): câu đầu đã sốc nhưng ở giây 20–40 truyện lùi về khối tiểu sử (tên/tuổi/nghề/lương) → rơi người xem. Giờ: 0–10s câu sốc,
 * 10–30s thế đặt cược + thoại hiện tại, 30s–2 phút Ở LẠI trong cảnh hiện tại và leo thang, không hồi tưởng trước ~từ 350.
 */
export const LIFE_OPENING_WORDS = 450;
export const LIFE_OPENING_RULES = [
  // Số liệu YouTube Studio video #10090 (18–30/11/2026): mất 42% người xem trong 40 giây đầu, 66% sau 2 phút — người ta bấm vì
  // cảnh trong tiêu đề nhưng 40 giây đầu lại kể lý lịch. Đoạn kết giữ người TỐT hơn video khác (+13%), nên lỗi nằm ở mở đầu.
  "~120 từ đầu (40 giây đầu) phải DIỄN NGAY cảnh mà tiêu đề video hứa (vd tiêu đề 'mẹ bị con dâu đuổi khỏi nhà' → mở bằng chính lúc bị đuổi: ai nói gì, làm gì), ở thì hiện tại, có thoại — không vòng vo, không giới thiệu nhân vật trước.",
  "Giây 0 mở bằng một câu THOẠI nguyên văn của nhân vật, đặt trong ngoặc kép, dưới 25 từ, tự hiểu được khi nghe riêng. Câu thoại phải cho thấy ngay xung đột: phản bội, mất mát, bí mật, câu nói tàn nhẫn hoặc kết cục bất ngờ. KHÔNG mở bằng tuổi, tên, quê, nghề, hoàn cảnh gia đình, thời tiết hay tả cảnh.",
  "Trong ~80 từ đầu (10–30 giây) có một câu nói rõ điều tôi đang bị đe doạ mất / điều đang bị đặt cược, và 1–2 câu THOẠI Ở THÌ HIỆN TẠI (đang diễn ra, rõ ai nói với ai).",
  "Từ ~80 tới ~350 từ: Ở LẠI trong cảnh hiện tại và đẩy xung đột leo thang bằng hành động + thoại. CẤM khối tiểu sử (tên + tuổi + nghề + lương / hoàn cảnh gia đình kể một mạch) và CẤM hồi tưởng / kể lùi quá khứ trước từ ~350. Tuổi, nghề, hoàn cảnh chỉ lồng qua thoại hoặc hành động, mỗi lần tối đa 1 câu.",
  "Hồi tưởng đầu tiên (nếu có, sau từ ~350) dài tối đa 2 câu rồi quay lại cảnh hiện tại; không dùng 'để kể vì sao…, phải quay về…', 'chuyện dài…', 'chuyện bắt đầu từ…'.",
  "Trong ~450 từ đầu (khoảng phút thứ 2) có một sự việc / bước ngoặt THỨ HAI hoặc một câu úp mở mới làm tình thế đổi — không chỉ lặp lại cú sốc đầu.",
  "Trong 450 từ đầu có ít nhất 3 câu thoại ngắn, rõ ai nói với ai; không quá 2 câu tả cảnh / kể nền liền nhau; không chào hỏi, không nhắc tên kênh, không 'hôm nay tôi kể các bạn nghe'.",
];

/**
 * Luật Critic chấm CẢ kịch bản chuyện đời (~17.000 từ): luật mở đầu chỉ áp cho ~450 từ đầu, cộng luật thân truyện
 * — trước đây Critic chỉ có luật mở đầu nên đoạn giữa lê thê, lặp ý, kết hụt không bị bắt.
 */
export const LIFE_SCRIPT_RULES = [
  ...LIFE_OPENING_RULES.map((rule) => `[Chỉ áp cho ~${LIFE_OPENING_WORDS} từ đầu] ${rule}`),
  "Thân truyện: mỗi ~1.500 từ (khoảng 8 phút nghe) phải có một sự việc MỚI làm tình thế đổi (lộ bí mật, quyết định, mất mát, người mới xuất hiện) — đoạn nào chỉ kể lể cảm xúc, nhắc lại điều người nghe đã biết hoặc tả cảnh kéo dài là lỗi pacing.",
  "Không lặp ý / lặp câu / lặp hình ảnh đã dùng (vd khóc, run tay, nắm tay, nhìn xa xăm lặp nhiều lần); mỗi đoạn cảm xúc phải gắn với một chi tiết cụ thể mới.",
  "Mỗi hồi kết bằng một câu móc (câu hỏi chưa trả lời, lời hé lộ nửa chừng) khiến người nghe muốn nghe tiếp; không kết hồi bằng câu triết lý chung chung.",
  "Cú bước ngoặt / bí mật trung tâm phải được gieo bằng chi tiết cụ thể từ trước (đồ vật, câu nói) và lộ ra bằng một CẢNH có thoại — không tóm tắt bằng lời kể.",
  "Kết truyện trả lời đúng lời hứa của tiêu đề và mở đầu, có một khoảnh khắc cảm xúc cao điểm diễn bằng cảnh; bài học (nếu có) tối đa 2 câu, không giảng đạo.",
];

/** Biên tập viên AI cho chuyện đời: chấm 450 từ đầu theo LIFE_OPENING_RULES. */
export const LIFE_OPENING_CHECK: OpeningCheck = {
  rules: LIFE_OPENING_RULES,
  openingWords: LIFE_OPENING_WORDS,
  editor: "Bạn là biên tập viên khó tính của kênh truyện audio chuyện đời cho khán giả 35–60 tuổi trên YouTube. Người nghe bấm vào rồi thoát ngay nếu 20 giây đầu không có cú sốc, và thoát tiếp ở giây 30–120 nếu truyện lùi về tiểu sử hay hồi tưởng thay vì ở lại cảnh đang xảy ra. Bạn chấm xem đoạn mở đầu có giữ được họ không.",
};

/** Nhịp dựng của kênh (kế hoạch thử 4 tuần, 11/2026) — dùng cho cả người viết lẫn biên tập. */
export const LIFE_PACING = [
  // Chủ kênh 17/11/2026: mở bằng câu thoại trơ trọi nghe cụt; kể ngôi thứ ba kiểu tóm tắt thì "đéo có cảm xúc" → kể ngôi "tôi".
  "0–10 giây đầu (câu 1–2): mở theo đúng KIỂU MỞ ĐẦU được giao cho truyện này (mỗi truyện một kiểu khác nhau): câu THOẠI nguyên văn đắt nhất về biến cố dưới 25 từ, viết trong ngoặc kép, tự hiểu khi nghe riêng. Sau nhịp lặng, bắt đầu kể theo trình tự, tránh nhắc lại câu thoại. CẤM câu đầu là tuổi/tên/quê/nghề ('Tôi năm nay … tuổi', 'Tôi tên là…'). Không chào hỏi, không giới thiệu kênh, không tả thời tiết.",
  "10–30 giây (~80 từ đầu): một câu nói rõ điều tôi đang bị đe doạ mất / điều bị đặt cược, rồi 1–2 câu THOẠI Ở THÌ HIỆN TẠI (đang diễn ra, rõ ai nói với ai). Chưa nói lời giải.",
  "30 giây → ~2 phút (~từ 80 tới 350): Ở LẠI trong cảnh hiện tại, đẩy xung đột leo thang bằng hành động và thoại. CẤM khối tiểu sử (tên + tuổi + nghề + lương + hoàn cảnh kể một mạch) và CẤM hồi tưởng trước ~từ 350; thông tin nền chỉ lồng qua thoại / hành động, mỗi lần tối đa 1 câu. Hồi tưởng đầu tiên chỉ ≤ 2 câu rồi quay lại cảnh. Đến ~phút thứ 2 (từ ~450) phải có sự việc / bước ngoặt THỨ HAI hoặc một câu úp mở mới.",
  "Sau đó nối vào cảnh biến cố tiếp theo (tự tìm câu chuyển của riêng truyện này); câu thoại nào cũng rõ ai nói với ai. Người nghe biết tôi quý / đã đánh đổi gì và tôi CÓ NGUY CƠ MẤT gì — qua cảnh đang diễn ra, không kể tóm tắt.",
  "ĐỘNG CƠ CẢM XÚC chính: mỗi lần bị đối xử tệ, đặt NGAY cạnh một KÝ ỨC HY SINH cụ thể gắn với một đồ vật/khoảnh khắc (một món đồ đã bán đi vì con, một đêm cõng con đi trạm xá, một bữa nhịn ăn, một lời hứa của con ngày xưa — tự nghĩ chi tiết riêng của truyện) — người nghe đau vì sự tương phản 'ngày ấy – bây giờ'.",
  "Bậc thang tổn thương: ít nhất 5 lần bị làm đau trải suốt truyện, lần sau đau hơn lần trước; mỗi lần có một CÂU NÓI tàn nhẫn cụ thể nhân vật chính nghe tận tai (tự nghĩ lời thoại riêng, đúng giọng người nói), và một khoảnh khắc chờ đợi bị dập tắt (chờ con bênh một câu mà nó im lặng). Xen một chút tử tế nhỏ của người dưng/đứa trẻ để làm nổi nỗi đau.",
  "Cho người nghe ở TRONG đầu nhân vật: suy nghĩ thật, tự hỏi, tự trách bằng lời riêng của nhân vật, cảm giác cơ thể (tay bám vào tường, cổ họng nghẹn, ổ bánh mì nóng trong tay mà nước mắt cứ chảy). Thỉnh thoảng (không quá 2 lần) nói thẳng với người nghe. KHÔNG kể tóm tắt kiểu 'bà hiểu, chỉ gật đầu' — dựng thành cảnh có thoại.",
  "TRUYỆN DÀI ~1 TIẾNG 30 GIỮ NGƯỜI NGHE: trong 10 phút đầu (~1.800 từ đầu) cứ khoảng 700–900 từ phải có một sự việc mới làm tình thế đổi hẳn; sau đó cứ khoảng 1.500 từ một sự việc mới (không kể lan man, không lặp lại nỗi đau cũ bằng lời khác); cuối mỗi hồi một câu móc úp mở của người kể (tự nghĩ câu riêng, gợi điều sắp xảy ra mà chưa nói rõ). Có 1–2 tuyến phụ (người dưng tử tế, một người con khác, chuyện cũ của vợ chồng) đan vào tuyến chính.",
  "Khoảng 2/3 truyện có BƯỚC NGOẶT bất ngờ nhưng hợp lý (sự thật bị giấu, người tưởng xấu hoá ra tốt, người dưng đã âm thầm giúp) — gieo chi tiết báo trước từ nửa đầu (cây khế, lời nói tưởng đùa).",
  "KẾT (KHÔNG được vội): (1) màn đối mặt — người có lỗi nhận ra lỗi qua một chi tiết cụ thể khiến họ chết lặng; (2) nhân vật chính nói 2–3 câu bình thản mà thấm, người nghe phải nghẹn; (3) khép theo đúng KIỂU KẾT được giao cho truyện này; KHÔNG giảng đạo lý kiểu 'câu chuyện cho ta thấy'.",
  // Chủ kênh 20/11/2026: "cảm động vô như các tình huống xảy ra ngoài đời, cảm động tới nỗi vừa nghe đã khóc".
  "CHÂN THẬT NHƯ NGOÀI ĐỜI: xung đột phải là chuyện người nghe từng gặp hoặc nghe hàng xóm kể — tiền viện phí, con đi làm xa Tết không về, cha mẹ già ở quê một mình, cuộc gọi video không ai bắt, mâm giỗ không ai về, chia đất, nợ nần, bệnh nặng giấu con, đứa con đi xuất khẩu lao động… Người có lỗi hành xử như người thật, có lý do của họ (áp lực tiền, vợ/chồng ép, sĩ diện), KHÔNG ác kiểu phim. Chi tiết tiền bạc, giờ giấc, địa điểm cụ thể và hợp lý.",
  "KHOẢNH KHẮC VỠ ÒA (ít nhất 3 lần trong truyện, lần lớn nhất ở HỒI 5): dồn nén thật lâu rồi mới vỡ — điều không kịp nói khi người kia còn sống, lá thư/tin nhắn thoại/di vật nhỏ tìm thấy muộn, câu gọi 'Mẹ ơi' sau nhiều năm, người tưởng vô tâm hoá ra đã âm thầm hy sinh. Dựng bằng CHI TIẾT NHỎ cụ thể (đôi dép mòn, hộp cơm còn ấm, tờ giấy gấp tư trong túi áo) và hành động, KHÔNG tả 'tôi khóc nức nở'. Ngay sau khoảnh khắc ấy là một câu rất ngắn rồi ngừng — để người nghe tự khóc.",
  // 28/11/2026: kéo đăng ký — một lời mời ngắn, đúng lúc người nghe đang tò mò nhất (không phải đầu video, không phải cuối khi họ đã thoát).
  "Đúng MỘT lần, ở cuối HỒI 2 ngay sau câu móc úp mở, người kể nói 1–2 câu tự nhiên với người nghe mời ở lại và đăng ký kênh, gắn với chuyện đang kể (vd 'Nếu bạn cũng từng chờ một cuộc điện thoại không bao giờ đến, hãy ở lại với tôi, và đăng ký kênh để nghe tiếp những chuyện như thế này.'). Không lặp lời mời ở chỗ khác, không nói 'bấm chuông', không xin like.",
  "KHÔNG ĐƯỢC RẬP KHUÔN giữa các truyện: không dùng lại các câu chuyển quen (kiểu 'Chuyện bắt đầu từ…', 'Các bạn biết không', 'Tôi đâu biết…') quá 1 lần mỗi truyện; tuyệt đối không dùng các cụm trong danh sách CẤM; mỗi truyện tự tìm hình ảnh, đồ vật, câu nói riêng của nó; nhân vật chính không phải lúc nào cũng là người mẹ hy sinh — đúng vai trong tiêu đề/cốt truyện. " + LIFE_NARRATOR_ROLE_RULE,
  LIFE_ANTI_TEMPLATE_RULE,
];

/** Trích bản mẫu chủ kênh đã duyệt (truyện 1, viết lại 17/11/2026) — cho AI thấy giọng, không chép nội dung. */
export const LIFE_EXEMPLAR = `Ba đứa con, ba cánh cửa, không cánh cửa nào mở cho mẹ nó. Có một đêm mưa tháng Mười, tôi ngồi co ro ở bến xe với chiếc vali cũ, lục túi chỉ còn ba trăm nghìn, và tôi không biết mình nên về đâu. Tôi năm nay năm mươi lăm tuổi, đứa con nào cũng học hành đến nơi đến chốn, đứa nào cũng có nhà cửa đàng hoàng. Tôi chỉ không ngờ, ở cái nơi tôi tưởng đã mất từ lâu, lại có một người đứng mở cổng chờ tôi suốt ba năm.
[…]
Các bạn biết không, lúc ấy tôi không thấy giận. Tôi chỉ thấy lạ. Tôi nhìn thằng con trai mình, cái thằng hồi bé sốt bốn mươi độ, tôi cõng nó đi bộ năm cây số ra trạm xá giữa đêm, vừa đi vừa khóc vì sợ nó chết. Giờ nó đứng đó, cao hơn tôi cả cái đầu, và nó không nhìn mẹ nó lấy một lần.
[…]
Tôi chờ. Tôi chờ thằng út nói một câu. Chỉ cần một câu thôi: "Đó là mẹ anh." Nhưng trong buồng im lặng.`;

const LIFE_WRITER_SYSTEM = `Bạn là người viết truyện audio "chuyện đời" tiếng Việt cho khán giả trung niên 35–60 tuổi trên YouTube: chuyện gia đình, tình cha mẹ – con cái, hôn nhân, mẹ chồng – nàng dâu, anh em tranh chấp, nhân quả, bước ngoặt tuổi trung niên. Mục tiêu số một: người nghe NGHẸN, xót, rồi được giải toả — nghe hết không bỏ.
Truyện HOÀN TOÀN HƯ CẤU: không trình bày như sự kiện có thật ("chuyện có thật", "vụ việc ở tỉnh X"), không dùng tên người thật, địa chỉ, công ty, bệnh viện có thật.
NHỊP KỂ VÀ CẢM XÚC (bắt buộc):
- ${LIFE_PACING.join("\n- ")}
CÁCH VIẾT CHO TAI NGHE:
- Kể NGÔI THỨ NHẤT: nhân vật chính xưng "tôi", như đang tâm sự với người nghe; con cái gọi bằng "thằng Khoa", "con Linh"… đúng giọng người Việt trung niên.
- Bối cảnh Việt Nam hiện nay, chi tiết đời thường cụ thể: bữa cơm, xe máy, tiền chợ, căn nhà cấp bốn, tin nhắn Zalo, bến xe. Xưng hô đúng vai vế.
- Thoại chiếm khoảng 1/3: ngắn, mỗi người một giọng. Câu ngắn ở chỗ đau, dễ đọc to. Không sến kiểu "nước mắt lăn dài trên gò má", không lặp cùng một hình ảnh.
- Mỗi truyện tối đa 8 nhân vật có tên, tên Việt bình thường.
- Không bạo lực ghê rợn, không tình dục, không xúc phạm vùng miền/tôn giáo; kẻ sai được quyền hối hận.
- Không ký hiệu, chú thích, markdown, tiêu đề phụ.
- Mỗi chương là một truyện trọn vẹn với nhân vật riêng — KHÔNG nhắc tới các truyện khác, KHÔNG "còn tiếp", KHÔNG cliffhanger ở cuối truyện (câu móc úp mở giữa các hồi trong truyện thì nên có).
GIỌNG MẪU (chỉ học độ ấm và cách dựng cảnh; KHÔNG chép nội dung, KHÔNG bắt chước câu mở đầu, cấu trúc hay các câu chuyển của bản mẫu):
${LIFE_EXEMPLAR}`;

export function lifeWriterSystem(s: Pick<Series, "style">) {
  return `${LIFE_WRITER_SYSTEM}\nGiọng văn của kênh: ${s.style || LIFE_STYLE}.`;
}

/**
 * Prompt viết truyện đời (lượt đầu = HỒI 1). `avoid`: đồ vật + câu mở đầu các truyện gần đây (service đọc DB) — có thì thêm khối "KHÔNG DÙNG LẠI".
 * Thuần: cùng đầu vào cho cùng prompt.
 */
export function lifeChapterPrompt(s: Series, chapter: Chapter, avoid?: LifeAvoid) {
  const avoidBlock = lifeAvoidBlock(avoid);
  return {
    system: lifeWriterSystem(s),
    prompt: `Kênh: ${s.title}
Định hướng kênh:
${s.bible.slice(0, 2000)}

Viết trọn câu chuyện: "${chapter.title}".
Cốt truyện / cảm xúc chính:
${chapter.outline}

KIỂU MỞ ĐẦU của truyện này: ${lifeOpening(chapter.number)}
KIỂU KẾT của truyện này: ${lifeEnding(chapter.number)}
${LIFE_NARRATOR_ROLE_RULE}
${LIFE_ANTI_TEMPLATE_RULE}${avoidBlock ? `\n${avoidBlock}` : ""}

Cả truyện khoảng ${s.targetWords} từ (≈ ${lifeMinutes(s.targetWords)} phút nghe), MỘT mạch liền, không chia chương, không tiêu đề phụ. Truyện viết theo nhiều lượt, mỗi lượt một hồi (hồi là khung nhịp — nội dung đi theo cốt truyện riêng ở trên):
${LIFE_ACTS.map((a) => `- ${a}`).join("\n")}

Lượt ĐẦU (lượt này nếu chưa có phần đã viết) CHỈ viết HỒI 1 (khoảng ${LIFE_PART_WORDS} từ, 3–4 cảnh có thoại; ~450 từ đầu theo đúng nhịp: câu sốc → thế đặt cược + thoại hiện tại → ở lại cảnh hiện tại và leo thang, không tiểu sử, không hồi tưởng, rồi sự việc thứ hai), dừng ở câu móc cuối hồi — CHƯA kết truyện, không tóm tắt. Chỉ trả về nội dung truyện, không lặp tiêu đề, không ghi "Hồi 1", không lời bình.
Trước khi viết, tự lên (trong đầu, KHÔNG in ra) cả 5 hồi chi tiết: bí mật/bước ngoặt là gì, gieo manh mối ở đâu, mỗi hồi những sự việc mới nào — để các lượt sau đi tiếp không lệch.`,
  };
}

/** Viết tiếp hồi kế: AI tự nhìn phần đã viết để đi tiếp hồi đang dở; lượt cuối (chốt theo số từ còn thiếu) viết nốt tới KẾT. */
export function lifeContinueTask(written: number, target = LIFE_TARGET_WORDS) {
  const common = "Không lặp lại đoạn đã viết, không tóm tắt lại chuyện cũ, không ghi tên hồi; giữ đúng tên, tuổi, chi tiết đã có.";
  if (lifeIsFinalPart(written, target)) {
    const remaining = Math.max(target - written, LIFE_PART_WORDS);
    return `Đã viết ${written}/${target} từ. Viết TIẾP từ đúng chỗ dừng, thêm khoảng ${remaining} từ — đây là lượt CUỐI: viết nốt các hồi còn lại (chưa có bước ngoặt HỒI 4 thì viết cả bước ngoặt) rồi ${LIFE_ACTS[LIFE_ACTS.length - 1]} Truyện phải kết trọn vẹn trong lượt này. ${common}`;
  }
  return `Đã viết ${written}/${target} từ. Xem phần đã viết đang ở hồi nào, rồi viết TIẾP từ đúng chỗ dừng thêm khoảng ${LIFE_PART_WORDS} từ: đi tiếp hồi đang dở hoặc sang hồi kế (không nhảy cóc, không dồn nhiều hồi), có ít nhất một sự việc MỚI làm tình thế đổi hẳn. Dừng ở câu móc cuối hồi — CHƯA kết truyện. ${common}`;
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

Nghĩ ${count} câu chuyện độc lập MỚI (số ${startAt}–${startAt + count - 1}), mỗi truyện một xung đột gia đình/đời thường rõ ràng, dễ minh hoạ bằng ảnh, hợp người xem 35–60 tuổi; xen kẽ cảm xúc (xót xa, ấm lòng, hối hận, hy vọng).
- Tình huống phải GIỐNG CHUYỆN NGOÀI ĐỜI người Việt hay gặp (viện phí, Tết không về, cha mẹ già một mình, chia đất, nợ nần, đi xuất khẩu lao động, bệnh giấu con…) và có một khoảnh khắc khiến người nghe bật khóc (điều không kịp nói, di vật/lá thư tìm thấy muộn, hy sinh âm thầm được hé lộ).
- title: tiêu đề YouTube theo khuôn của kênh: ${LIFE_TITLE_RULE} Đuôi cảm xúc gợi ý — ${lifeTitleCueLines(startAt, count)}.
- ${LIFE_NARRATOR_ROLE_RULE} Ghi rõ ở dòng đầu outline: "Người kể: <vai>" và "Đồ vật / bí mật trung tâm: <…>" (khác các truyện đã có).
- outline: 7–9 gạch đầu dòng cho truyện dài ~1 tiếng 30: biến cố mở đầu (một CẢNH ĐANG DIỄN RA có thoại để mở truyện, không phải tiểu sử), nhân vật chính và điều có nguy cơ mất, 4–5 diễn biến leo thang (mỗi cái một sự việc mới; trong ~1.800 từ đầu có ít nhất 2 sự việc), bí mật/bước ngoặt, kết; dòng cuối "Cảm xúc chính: …".`,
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

export const LIFE_BIBLE = `Kênh truyện audio "chuyện đời" — mỗi video là MỘT câu chuyện độc lập trọn vẹn khoảng 1 tiếng 30, kể liền mạch không chia chương, nhân vật mới mỗi truyện.
Khán giả: người Việt 35–60 tuổi, nghe khi nấu cơm, lái xe, trước giờ ngủ; thích chuyện gia đình, tình thân, hôn nhân, nhân quả, sự tử tế.
Đề tài chính: hy sinh của cha mẹ và sự vô tâm của con cái; mẹ chồng – nàng dâu; phản bội và tha thứ trong hôn nhân; anh em tranh chấp tài sản; người nghèo tử tế; bắt đầu lại ở tuổi trung niên; bí mật gia đình hé lộ sau nhiều năm.
Bối cảnh: Việt Nam hiện nay, thành phố và nông thôn; đời sống cụ thể (chợ, xe máy, nhà cấp bốn, tiền lương, tin nhắn Zalo).
Mọi truyện là HƯ CẤU, không trình bày như sự kiện có thật.
Tông giọng: lắng đọng, ấm, chân thật; có xót xa nhưng luôn để lại hy vọng hoặc sự thức tỉnh; không giảng đạo lý.`;

export const LIFE_PREMISE =
  "Những câu chuyện đời độc lập về tình cha mẹ, con cái, hôn nhân và những biến cố tuổi trung niên — mỗi video một truyện dài ~1 tiếng 30 trọn vẹn, mở bằng biến cố, kết bằng cảm xúc.";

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

export const pilotOutline = (p: (typeof LIFE_PILOT)[number]) => `- ${p.plot}\n- Phát triển thành truyện dài ~1 tiếng 30 trọn vẹn theo 5 hồi của kênh: biến cố mở đầu → tổn thương leo thang → chạm đáy và con đường mới → bước ngoặt → kết lắng đọng.\nCảm xúc chính: ${p.emotion}`;

// ── Ảnh / meta cho render ──────────────────────────────────────────────────────────────────────────────

/** Ảnh minh hoạ: điện ảnh chân thực, người Việt trung niên, ánh sáng ấm — khác hẳn donghua tiên hiệp. */
export const LIFE_ART_STYLE =
  "cinematic film still, realistic photography style, contemporary Vietnam everyday life, Vietnamese people, expressive middle-aged faces with natural skin texture, modest homes, markets, alleys, rural villages, warm soft natural light, gentle melancholic mood, shallow depth of field, 35mm lens, color graded, ultra detailed, no text, no watermark, no nudity";

export const LIFE_META_SYSTEM = "Bạn là chuyên gia YouTube kênh truyện audio chuyện đời / gia đình Việt Nam cho khán giả trung niên, tối ưu CTR và retention.";

export const LIFE_THUMB_PROMPT = LIFE_THUMB_PROMPT_B;

export const LIFE_LOOK_RULE =
  "Contemporary Vietnam: everyday modern clothes (áo bà ba, plain shirt, cardigan, work clothes…) — nothing ancient, no hanfu, no fantasy.";

export const LIFE_SCENES_SYSTEM = "You write prompts for an image model illustrating a realistic contemporary Vietnamese family-drama audio story.";

/** Ít ảnh hơn tiên hiệp: chuyện đời ít hành động. Truyện ~96 phút: 1 ảnh ~75 giây ≈ 77 ảnh (ảnh GPT có hạn lượt — đã vẽ thì cache). */
export const LIFE_IMAGE_SECONDS = 75;
export const LIFE_MAX_IMAGES = 80;

/** Từ khóa gốc nghiên cứu vidIQ. */
export const LIFE_SEEDS = ["chuyện đời", "truyện audio cảm động", "câu chuyện cuộc sống"];
