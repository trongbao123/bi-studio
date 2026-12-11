// Định hướng sáng tác chuyện đời — NGUỒN DUY NHẤT cho dàn ý, Story Architect, Script Doctor và phần định hướng của Writer.
// Chỉ định hướng sáng tác, cấu trúc xung đột, hành trình cảm xúc, khả năng hành động của nhân vật và tiêu chuẩn kiểm duyệt;
// quy định văn phong nằm ở life.ts.
import { LIFE_OVERUSED_OBJECTS } from "./life-anti-template";

const PERCENT = 100;
const EMOTION_ARC = "TÒ MÒ → BẤT BÌNH → TỨC GIẬN → HỒI HỘP → MONG CHỜ → GIẢI TỎA → DƯ ÂM";

/** 7 điều mỗi dàn ý phải xác định về người gây xung đột; `label` là đầu dòng trong dàn ý. */
export const LIFE_CONFLICT_FIELDS = [
  { id: "agent", label: "Người gây xung đột", hint: "ai, quan hệ gì với nhân vật chính" },
  { id: "action", label: "Hành động gây xung đột", hint: "việc cụ thể họ làm" },
  { id: "motive", label: "Động cơ", hint: "vì sao họ làm vậy" },
  { id: "benefit", label: "Lợi ích", hint: "họ muốn đạt gì" },
  { id: "weakness", label: "Điểm yếu", hint: "điều khiến họ có thể thất bại" },
  { id: "consequence", label: "Hậu quả", hint: "ảnh hưởng tới nhân vật chính" },
  { id: "response", label: "Phản ứng", hint: "nhân vật chính làm gì để đổi tình thế" },
] as const;

/** Cơ chế cao trào — luân phiên giữa các truyện, không dùng cùng một cơ chế cho nhiều truyện liên tiếp. */
export const LIFE_CLIMAX_MECHANISMS = [
  { id: "phan-khang", label: "phản kháng trực diện" },
  { id: "tu-thua", label: "đối phương thất bại vì chính lựa chọn của mình" },
  { id: "tu-bo-loi-ich", label: "nhân vật chính từ bỏ một lợi ích để giữ phẩm giá" },
  { id: "vi-the-moi", label: "xây dựng được vị thế mới" },
  { id: "mat-ung-ho", label: "người gây xung đột mất sự ủng hộ" },
  { id: "dao-chieu", label: "một quyết định đảo chiều quyền lực" },
  { id: "doi-dien-hau-qua", label: "các nhân vật buộc đối diện hậu quả" },
  { id: "roi-doc-hai", label: "rời một mối quan hệ độc hại" },
  { id: "chung-minh-bang-hanh-dong", label: "sự thật được chứng minh thông qua hành động" },
] as const;

/** Nhóm nội dung — luân phiên để không làm liên tục tranh nhà/đất/mẹ mất/con bất hiếu. `priority`: họ đề tài thắng theo số liệu YouTube. */
export const LIFE_CONTENT_GROUPS = [
  { id: "gia-dinh", label: "Gia đình", themes: "thiên vị, tranh tài sản, trách nhiệm chăm sóc cha mẹ", priority: true },
  { id: "hon-nhan", label: "Hôn nhân", themes: "phản bội, kiểm soát tài chính, coi thường bạn đời", priority: true },
  { id: "me-chong-nang-dau", label: "Mẹ chồng – nàng dâu", themes: "quyền quyết định, định kiến, can thiệp đời tư", priority: true },
  { id: "anh-chi-em", label: "Anh chị em", themes: "lợi dụng, vay nợ, chiếm đoạt công sức", priority: false },
  { id: "hang-xom", label: "Hàng xóm", themes: "vu oan, tranh chấp, đố kỵ", priority: false },
  { id: "cong-viec", label: "Công việc", themes: "chèn ép, cướp công, phân biệt địa vị", priority: false },
  { id: "kinh-doanh", label: "Kinh doanh", themes: "phản bội đối tác, lợi dụng lòng tin", priority: false },
  { id: "tinh-ban", label: "Tình bạn", themes: "ghen ghét, phản bội, lợi dụng", priority: false },
  { id: "tuoi-gia", label: "Tuổi già", themes: "quyền tự quyết, tài chính, phẩm giá", priority: false },
  { id: "xa-hoi", label: "Xã hội", themes: "coi thường người nghèo, định kiến nghề nghiệp", priority: false },
] as const;

/** Tỷ lệ truyện của một lứa thuộc nhóm ưu tiên (Gia đình / Hôn nhân / Mẹ chồng – nàng dâu); phần còn lại rải các nhóm khác. */
export const LIFE_PRIORITY_GROUP_SHARE = 0.5;
/** Tỷ lệ tối đa truyện của một lứa dùng mô-típ bí mật qua di vật/lá thư/nhật ký/đồ vật. */
export const LIFE_RELIC_MAX_SHARE = 1 / 3; // clean-scan-allow: phân số 1/3 nguyên văn định hướng
/** Số phương án Architect tối đa (trên 5) dùng mô-típ di vật. */
export const LIFE_RELIC_MAX_DIRECTIONS = 1;

/** Cụm nhận ra truyện dựa vào bí mật qua di vật/lá thư/nhật ký/đồ vật trong dàn ý. */
export const LIFE_RELIC_CUES = ["di vật", "lá thư", "bức thư", "thư để lại", "nhật ký", "sổ tiết kiệm", "di chúc", "chiếc hộp", ...LIFE_OVERUSED_OBJECTS] as const;

/**
 * Mô-típ cấm/hạn chế. `cues`: từ khoá nhận ra trong nội dung; `relic`: nhóm "bí mật qua di vật" (tối đa 1/5 phương án, ≤1/3 lứa dàn ý).
 * Architect tự khai id hướng dính, `pickLifeDirection` loại hướng dính (trừ khi cả 5 đều dính).
 */
export const LIFE_FORBIDDEN_TROPES = [
  { id: "benh-nan-giau-con", label: "bệnh hiểm nghèo / bệnh nan y dùng để ép cảm xúc, giấu con đến phút chót", cues: ["ung thư giai đoạn cuối", "bệnh nan y", "bệnh hiểm nghèo", "giấu bệnh"], relic: false },
  { id: "thu-long-gia-ngheo", label: "đại gia giả nghèo / giả bệnh để thử lòng con cái", cues: ["giả nghèo", "giả bệnh", "thử lòng"], relic: false },
  { id: "mat-tri-nho", label: "mất trí nhớ rồi nhớ lại", cues: ["mất trí nhớ"], relic: false },
  { id: "tom-bi-trao-con", label: "con bị tráo / bế nhầm từ bệnh viện", cues: ["bị tráo", "bế nhầm"], relic: false },
  { id: "dai-gia-an-danh", label: "người nghèo hoá ra là đại gia / chủ tịch ẩn danh", cues: ["đại gia ẩn danh", "chủ tịch ẩn danh", "hoá ra là chủ", "hóa ra là chủ"], relic: false },
  { id: "than-phan-bat-ngo", label: "thân phận thật của một nhân vật bất ngờ lộ ra để đảo cục diện", cues: ["thân phận thật", "thân phận bí mật", "hóa ra là con ruột", "hoá ra là con ruột"], relic: false },
  { id: "nguoi-giau-giai-cuu", label: "người giàu / quý nhân bỗng xuất hiện giải cứu toàn bộ mâu thuẫn", cues: ["quý nhân xuất hiện", "người giàu xuất hiện", "ông chủ lớn xuất hiện", "mạnh thường quân xuất hiện"], relic: false },
  { id: "ke-xau-thu-nhan", label: "kẻ xấu đột nhiên thú nhận mọi chuyện", cues: ["đột nhiên thú nhận", "bỗng thú nhận", "tự thú nhận hết", "thú nhận tất cả"], relic: false },
  { id: "do-vat-hop-cu", label: "hộp thiếc / hộp bánh quy chứa bí mật", cues: LIFE_OVERUSED_OBJECTS, relic: true },
  { id: "bi-mat-sau-tang", label: "bí mật hé lộ sau đám tang / sau khi người thân chết, qua di vật hoặc nhật ký", cues: ["di vật", "nhật ký", "sau đám tang", "sau khi mất"], relic: true },
  { id: "di-chuc-bat-ngo", label: "di chúc bất ngờ đảo cục diện", cues: ["di chúc"], relic: true },
  { id: "thu-nguoi-da-mat", label: "lá thư của người đã mất", cues: ["lá thư để lại", "thư để lại", "thư của người đã mất", "lá thư cuối"], relic: true },
  { id: "so-tiet-kiem-giau", label: "sổ tiết kiệm giấu kín được phát hiện", cues: ["sổ tiết kiệm"], relic: true },
  { id: "hy-sinh-am-tham", label: "cha mẹ / người thân hy sinh âm thầm nhiều năm, đến cuối con cái mới biết", cues: ["hy sinh âm thầm", "âm thầm hy sinh", "âm thầm giúp đỡ"], relic: false },
] as const;

/** 5 hồi + tỷ lệ độ dài; `brief` là khung nhịp, nội dung đi theo cốt truyện riêng của từng truyện. */
const LIFE_ACT_DEFS = [
  { name: "Bất công xuất hiện", share: 10, brief: "mở thẳng bằng hành động/tình huống gây xung đột mà tiêu đề hứa; xác lập người gây xung đột, lợi ích đối lập và lý do người nghe quan tâm; người nghe hiểu nhân vật chính quý gì / có nguy cơ mất gì qua cảnh và thoại, không dài dòng tiểu sử hay quá khứ." },
  { name: "Xung đột leo thang", share: 25, brief: "nhân vật chính tìm cách giải quyết nhưng bị cản; người gây xung đột tiếp tục hành động vì lợi ích; mỗi nấc là một LẦN ĐỐI ĐẦU với sự việc mới và một câu nói khó quên; quyết định của nhân vật bắt đầu tạo hậu quả, tình hình thực sự đổi." },
  { name: "Dồn ép và chuyển thế", share: 25, brief: "nguy cơ mất điều quan trọng; phương án ban đầu hết tác dụng; nhân vật chính nhận ra sai lầm, tìm điểm yếu của đối phương hoặc cách khác, chuyển từ bị động sang chủ động; không lặp kiểu chạm đáy của truyện khác." },
  { name: "Nhân vật chính CHỦ ĐỘNG ra tay", share: 25, brief: "hành động quyết định theo một cơ chế cao trào riêng của truyện (đối mặt trực tiếp, phản công bằng chứng cứ hoặc lập luận, từ chối tiếp tục chịu đựng, quyết định dứt khoát đổi cuộc sống, lật ngược tương quan quyền lực, để người gây xung đột phải chịu trách nhiệm hoặc hệ quả từ chính sai lầm của họ, sự thật sáng tỏ qua hành động); không mặc định là bí mật hé lộ, không dùng phép màu hay nhân vật mới xuất hiện giải quyết toàn bộ." },
  { name: "Nhân quả và giải toả", share: 15, brief: "hậu quả thực tế: người gây xung đột có thể mất quyền lực, lợi ích, uy tín, quan hệ, cơ hội; nhân vật chính lấy lại phẩm giá, quyền tự quyết hoặc bình yên; KẾT theo KIỂU KẾT được giao cho truyện này (không vội), giải toả tương xứng, dư âm tự nhiên." },
] as const;

/** Tỷ lệ độ dài 5 hồi theo thứ tự (cộng 100). */
export const LIFE_ACT_SHARES: number[] = LIFE_ACT_DEFS.map((act) => act.share);

function actLine(index: number, words?: number): string {
  const act = LIFE_ACT_DEFS[index];
  const size = words === undefined ? "" : `, ≈${words} từ`;
  return `HỒI ${index + 1} — ${act.name} (${act.share}%${size}): ${act.brief}`;
}

/** Số từ mỗi hồi của truyện dài `target` từ, theo LIFE_ACT_SHARES. */
export const lifeActWords = (target: number): number[] => LIFE_ACT_SHARES.map((share) => Math.round((target * share) / PERCENT));

/** 5 hồi kèm tỷ lệ (khung nhịp — nội dung đi theo cốt truyện riêng). */
export const LIFE_ACTS: string[] = LIFE_ACT_DEFS.map((_, i) => actLine(i));

/** 5 hồi kèm số từ ước tính cho truyện dài `target` từ (prompt viết truyện). */
export const lifeActLines = (target: number): string[] => lifeActWords(target).map((words, i) => actLine(i, words));

const MECHANISM_LIST = LIFE_CLIMAX_MECHANISMS.map((m) => m.label).join("; ");
const GROUP_LIST = LIFE_CONTENT_GROUPS.map((g) => `${g.label} (${g.themes})`).join("; ");
const CONFLICT_LIST = LIFE_CONFLICT_FIELDS.map((f) => `${f.label} (${f.hint})`).join("; ");
const TROPE_LIST =
  "bí mật sau đám tang; di chúc bất ngờ; lá thư của người đã mất; sổ tiết kiệm giấu kín; cha mẹ hy sinh âm thầm nhiều năm; đại gia giả nghèo; thân phận thật bất ngờ; người giàu xuất hiện giải cứu; bệnh hiểm nghèo để ép cảm xúc; kẻ xấu đột nhiên thú nhận";

/** Bản sắc + hành trình cảm xúc: nền chung cho mọi prompt sáng tác. */
export const LIFE_IDENTITY_RULE = `Truyện tâm lý gia đình và xã hội Việt Nam về bất công, mâu thuẫn giữa người với người, lòng tự trọng, phẩm giá và hệ quả của lựa chọn. Hấp dẫn bởi diễn biến, hành động và xung đột thực sự, KHÔNG dựa vào bí mật giấu trong quá khứ. Cảm xúc đi ${EMOTION_ARC}: thấy bất công thì tức, muốn biết kẻ gây ra phải đối mặt hậu quả gì hoặc nhân vật chính lấy lại phẩm giá thế nào. Cảm xúc đến từ diễn biến thật; không bi luỵ, không ép nước mắt, không kéo dài đau khổ để kích thích cảm xúc; không biến mọi truyện thành một công thức (người tốt bị chèn ép → kẻ xấu lộng hành → quả báo).`;

/** Nhân vật chính chủ động. */
export const LIFE_PROTAGONIST_RULE =
  "Nhân vật chính có năng lực hành động và quyền quyết định số phận; có thể yếu thế về tiền, địa vị, quyền lực nhưng biết quan sát, suy nghĩ, lựa chọn, phản kháng. KHÔNG chỉ chịu đựng, nhẫn nhịn, hy sinh âm thầm, chờ người khác giải cứu hay chờ một bí mật lộ ra để được minh oan. Mỗi quyết định quan trọng tạo hậu quả và đổi diễn biến; bước ngoặt lớn nhất xuất phát trực tiếp hoặc gián tiếp từ hành động của nhân vật chính.";

/** Người gây xung đột. */
export const LIFE_CONFLICT_RULE = `Mỗi truyện xác định rõ: ${CONFLICT_LIST}. Người gây xung đột không nhất thiết hoàn toàn xấu: lòng tham, định kiến, sĩ diện, ích kỷ, sợ hãi, thiên vị hoặc lợi ích đối lập. Không lấy "đồ vật / bí mật trung tâm" làm nền mặc định.`;

/** Đối đầu và leo thang. */
export const LIFE_ESCALATION_RULE =
  "4–5 lần đối đầu thực sự, không lặp một kiểu cãi to dần: mỗi lần đổi ít nhất một yếu tố (tương quan quyền lực, quan hệ, lợi ích các bên, thông tin nắm giữ, mức rủi ro, lựa chọn còn lại, cái giá nếu thất bại); lần sau là hệ quả hợp lý của lần trước; không để nhân vật liên tục bị sỉ nhục rồi nhẫn nhịn mà không tiến triển.";

/** Kiểm soát mô-típ lặp + đa dạng cơ chế cao trào. */
export const LIFE_MOTIF_RULE = `Mô-típ bí mật phát hiện qua di vật / lá thư / nhật ký / đồ vật: ≤ 1/3 số truyện của một lứa (Story Architect: tối đa ${LIFE_RELIC_MAX_DIRECTIONS}/5 phương án). Hạn chế tối đa: ${TROPE_LIST}. Không chỉ đổi tên, nghề, bối cảnh để tái dùng cùng cốt truyện. Cao trào không mặc định là bí mật hé lộ; luân phiên cơ chế (${MECHANISM_LIST}) và không dùng cùng một cơ chế cho nhiều truyện liên tiếp.`;

/** Đa dạng nhóm nội dung giữa các truyện. */
export const LIFE_GROUP_RULE = `Nhóm nội dung (mỗi truyện thuộc đúng một nhóm): ${GROUP_LIST}. Không làm liên tục tranh nhà, tranh đất, mẹ mất, con bất hiếu; không để hai truyện liền nhau cùng nhóm. Ưu tiên nhưng không độc chiếm hai họ đề tài thắng theo số liệu YouTube (cha/mẹ bị con–dâu đối xử tệ; hôn nhân phản bội): khoảng ${LIFE_PRIORITY_GROUP_SHARE * PERCENT}% truyện của lứa thuộc Gia đình / Hôn nhân / Mẹ chồng – nàng dâu, phần còn lại rải các nhóm khác.`;

/** Định hướng cho dàn ý và Story Architect: bản sắc, nhân vật chính, người gây xung đột, leo thang, mô-típ, nhóm nội dung. */
export const LIFE_DIRECTION_BRIEF = [LIFE_IDENTITY_RULE, LIFE_PROTAGONIST_RULE, LIFE_CONFLICT_RULE, LIFE_ESCALATION_RULE, LIFE_MOTIF_RULE, LIFE_GROUP_RULE].join("\n- ");

/** Phần định hướng/cảm xúc/nhân vật trong system prompt Writer (không đụng văn phong). */
export const LIFE_WRITER_DIRECTION = `${LIFE_IDENTITY_RULE} ${LIFE_PROTAGONIST_RULE}`;

/** Danh sách "loại ngay" của Script Doctor: lỗi nặng, dính một mục là trượt. */
export const LIFE_DISQUALIFIERS = [
  { id: "dung-yen-15-phut", label: "nghe 15 phút mà cốt truyện chưa tiến triển" },
  { id: "bi-chui-suot-truyen", label: "nhân vật chính bị chửi suốt truyện" },
  { id: "phan-dien-ngu", label: "phản diện ngu bất thường để nhân vật chính thắng" },
  { id: "keo-dai-mau-thuan", label: "mâu thuẫn giải được bằng một cuộc nói chuyện mà cố kéo dài" },
  { id: "phu-thuoc-twist-cuoi", label: "cả truyện phụ thuộc một twist cuối" },
  { id: "doi-ten-thanh-truyen-khac", label: "thay tên nhân vật là thành truyện khác (trùng cốt truyện tác phẩm trước)" },
  { id: "ket-bai-giang", label: "kết bằng bài giảng đạo đức" },
] as const;

export type LifeDisqualifierId = (typeof LIFE_DISQUALIFIERS)[number]["id"];

export const LIFE_STYLE_MASTER = `1. Bản sắc tác giả: nhà văn Việt Nam chuyên truyện tâm lý gia đình & đời sống xã hội, quan sát tinh tế bản chất con người; hiểu cách người Việt suy nghĩ, cư xử, tranh cãi, giữ thể diện, yêu thương, ích kỷ, đối diện lựa chọn khó. Viết như người từng trải, không như AI mô phỏng văn chương; có cá tính, sức sống, khiến người nghe quên đây là truyện sáng tác.
2. Phong cách: mộc mạc không sơ sài; đời thường không tầm thường; sâu sắc không triết lý dài dòng; kịch tính không cường điệu; giàu cảm xúc không bi lụy; sắc bén không cực đoan; dễ nghe không đơn điệu; có chất văn học không phô diễn câu chữ. Tiếng Việt tự nhiên cho người trưởng thành/trung niên; vốn từ chính xác theo hoàn cảnh, tuổi, tầng lớp. Không cố mọi câu đều đẹp — câu bình thường đúng hoàn cảnh nặng hơn đoạn hoa mỹ.
3. Giọng kể: tự nhiên như kể chuyện đã thực sự xảy ra; người kể có góc nhìn, cá tính, giới hạn nhận thức; không giọng báo cáo/tóm tắt/thuyết minh đạo đức; không giải thích mọi hành động, suy nghĩ; tin người nghe tự suy luận, tự cảm nhận bất công, tự đánh giá đúng sai.
4. Câu và nhịp: kết hợp câu ngắn/vừa/dài; cảnh đối đầu nhịp nhanh, dứt khoát, lời thoại có sức nặng; cảnh đời thường chậm hơn để dựng không khí, quan hệ, tâm lý; khoảnh khắc quyết định có thể dùng khoảng lặng/câu ngắn. Không lặp một cấu trúc câu; không liên tục đoạn một câu để kịch tính giả; không kéo một khoảnh khắc đơn giản thành nhiều đoạn; mỗi đoạn có mục đích.
5. Miêu tả: chi tiết cụ thể, chân thực, có giá trị kể chuyện; miêu tả không gian, đồ vật, cử chỉ, thói quen khi giúp hiểu nhân vật/hoàn cảnh; không tả thời tiết, ánh sáng, cây cối, gió chỉ để lấp; không quá nhiều chi tiết tượng trưng; thể hiện hoàn cảnh qua những gì nhân vật làm, dùng, quan tâm, lựa chọn. Một chi tiết đời thường đúng chỗ hơn mười câu hoa mỹ.
6. Hội thoại: giống người Việt thật nói; mỗi người một giọng theo tuổi, nghề, vùng, tính cách, trình độ, vị thế; có thể vòng vo, mỉa mai, né tránh, ngắt lời, giữ thể diện, nói một đằng nghĩ một nẻo; khai thác ẩn ý. Người ích kỷ không tự nhận ích kỷ; kẻ thao túng dùng lời nghe rất hợp lý; người có lỗi biến mình thành nạn nhân; người bị tổn thương không nhất thiết khóc hay nói hết. Cảnh đối đầu: va chạm lợi ích, quyền lực, lòng tự trọng, quan điểm sống. Không biến đối thoại thành diễn văn; không để nhân vật thay nhau nói đạo lý hoàn hảo; không dùng thoại nhắc lại điều người nghe đã biết.
7. Cảm xúc: qua hành động, lựa chọn, lời nói, thay đổi thái độ, cử chỉ, khoảng lặng, phản ứng người xung quanh, hậu quả quyết định. Để người nghe tức vì việc kẻ gây xung đột làm, không nói liên tục là đáng giận; để họ cảm tổn thương từ cách nhân vật bị đối xử, không bằng chuỗi ẩn dụ; giải tỏa từ hành động và kết quả thực tế, không từ bài phát biểu cuối truyện. Không ép người nghe thương, khóc hay căm ghét.
8. Tâm lý: nội tâm có chiều sâu nhưng không chiếm nhiều thời lượng; chỉ khai thác suy nghĩ khi giúp hiểu động cơ, mâu thuẫn, do dự, quyết định sắp tới; không nghĩ đi nghĩ lại một chuyện; không giải thích tâm lý khi hành động/thoại đã rõ; nhân vật có thể tự lừa mình, hiểu sai người khác, đổi quan điểm, nhận ra mình sai; không biến nhân vật thành công cụ truyền thông điệp đạo đức.
9. Cảnh xung đột: có sức nặng, va chạm thật; không chỉ dựa vào la hét, chửi mắng, sỉ nhục, khóc lóc; khai thác bất công qua thiên vị, yêu cầu vô lý, lời ẩn ý, áp đặt quyền lực, hành động gây hại trực tiếp. Nhân vật chính phản ứng hợp tính cách, hoàn cảnh; phản kháng có sức thuyết phục, không thành màn đáp trả hoàn hảo thiếu thực tế; chiến thắng đến từ quyết định, năng lực, bản lĩnh hoặc sự chuẩn bị đã dựng từ trước.
10. Viết cho người nghe (video giọng đọc): câu dễ hiểu ngay lần nghe đầu; tránh câu quá dài nhiều mệnh đề lồng; tránh quá nhiều tên nhân vật trong một cảnh; làm rõ ai đang nói khi nhiều người thoại; chuyển cảnh tự nhiên, rõ thời gian/không gian; không phụ thuộc định dạng chữ, chú thích, thị giác; dấu câu tạo nhịp đọc tự nhiên. Đọc thành tiếng phải trôi chảy, không cảm giác văn AI.
11. Dấu hiệu văn phong AI — hạn chế tối đa: "Không phải vì... mà là vì..."; "Không chỉ... mà còn..."; "Có những nỗi đau không thể gọi thành tên"; "Một thứ cảm xúc khó diễn tả thành lời"; "Câu nói ấy như một nhát dao đâm vào tim"; "Từng lời nói như cứa vào lòng"; "Căn phòng chìm vào im lặng"; "Bầu không khí nặng nề đến nghẹt thở"; "Thời gian như ngừng lại"; "Mọi thứ dường như sụp đổ"; "Cuộc đời vốn dĩ là như vậy"; "Có lẽ đó chính là ý nghĩa thực sự của gia đình"; "Nhưng ông đâu biết rằng..."; "Điều xảy ra tiếp theo đã thay đổi tất cả". Không lạm dụng siết chặt bàn tay, cắn chặt môi, quay mặt đi, nước mắt lăn dài, giọng run run. Không liên tiếp câu đối lập, liệt kê ba vế, kết bằng câu triết lý. Không lặp một thông tin bằng nhiều cách để tăng độ dài. Không chèn nhận xét tác giả sau mỗi sự kiện. Không cấm tuyệt đối — chỉ dùng khi thật phù hợp, không thành thói quen.
12. Chuyển cảnh & kết chương: chuyển bằng diễn biến, hành động, hậu quả tự nhiên; không mở chương bằng tóm tắt chương trước; không kết mọi chương bằng báo trước biến cố lớn; tò mò từ tình huống chưa giải quyết, quyết định của nhân vật, hậu quả người nghe chờ; không cliffhanger giả tạo.
13. Kết tác phẩm: hệ quả thực tế từ lựa chọn của nhân vật; giải tỏa, lấy lại công bằng, phẩm giá, quyền tự quyết; không bắt buộc hòa giải; không bắt người có lỗi quỳ xin tha; không ép mọi nhân vật nhận ra bài học; không tổng kết đạo lý dài; ưu tiên một hành động, một cuộc đối thoại hoặc một hình ảnh đời thường đủ khép hành trình.
14. Tự do sáng tác: nguyên tắc là định hướng chất lượng, không phải công thức máy móc; tác giả linh hoạt nhịp, cấu trúc câu, giọng, nội tâm, thủ pháp; không hy sinh sự tự nhiên để tuân thủ mọi quy tắc trong từng đoạn; ưu tiên câu chuyện sống động, hấp dẫn, chân thực, đáng nhớ. Chỉ xuất nội dung truyện; không giải thích kỹ thuật, không bình luận, không chèn hướng dẫn sản xuất.`;

export const LIFE_STYLE_COMPACT = `- Kể mộc như người trong cuộc, chỉ kể điều mình biết.
- Câu cho tai nghe: rõ ai nói, ngắt nhịp tự nhiên.
- Gợi cảm xúc qua việc làm, lời nói, đừng chồng ẩn dụ.
- Thoại có ẩn ý, mỗi người một giọng.
- Ít nội tâm, chỉ soi động cơ hay quyết định.
- Xung đột từ va chạm lợi ích, đừng la hét suông.
- Kết bằng hành động và hệ quả, đừng giảng đạo.
- Tránh “nhát dao đâm vào tim”, “nước mắt lăn dài”, “giọng run run”, “siết chặt bàn tay”, “cắn chặt môi”, “thời gian như ngừng lại”. Không cấm tuyệt đối — đừng thành thói quen.

Văn AI thông thường (TRÁNH):
Bà Lan đứng chết lặng. Từng lời nói của con dâu như những nhát dao cứa vào trái tim già nua của bà. Bà không thể tin rằng sau bao nhiêu năm hy sinh, thứ bà nhận lại chỉ là sự lạnh lùng và khinh miệt. Nước mắt bà lặng lẽ lăn dài trên gò má nhăn nheo. Căn phòng chìm vào một sự im lặng đến nghẹt thở.

Văn đời thường, có sức nặng (HƯỚNG TỚI):
— Mẹ xuống bếp ăn trước đi. Hôm nay toàn khách bên công ty anh Hùng, mẹ ngồi đây cũng chẳng biết nói chuyện gì.
Bà Lan nhìn con trai.
Hùng đang gắp thức ăn cho người khách ngồi bên cạnh. Nghe vợ nói, anh chỉ quay sang:
— Ừ, mẹ xuống dưới ăn đi. Lát con xuống.
Bà đặt đôi đũa xuống.
— Cái bàn này mẹ mua hồi hai đứa cưới nhau, phải không Hùng?
— Mẹ, đang có khách...
— Mẹ hỏi có phải không?
Hùng không trả lời.
Bà đứng dậy, lấy túi xách trên thành ghế.
— Thế thì hai đứa cứ ăn. Mai mẹ gọi người sang lấy lại mấy thứ mẹ mua. Nhà chúng mày, mẹ không tiện ngồi. Đồ của mẹ, chắc chúng mày cũng không tiện dùng.
(Tạo bất công, tức giận, tò mò về điều người mẹ sẽ làm tiếp — không cần một câu tả nước mắt.)`;
