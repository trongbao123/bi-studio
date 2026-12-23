import type { GuardedClaim } from "../interfaces/GuardedClaim.interface";

/** Câu trích ngắn hơn ngần này từ không chứng minh được gì. */
export const MIN_EVIDENCE_WORDS = 4;
/** Mã nguồn của kết quả và lịch FPL trong hồ sơ soát. */
export const FPL_SOURCE_ID = "fpl";
/** Số nói "gần", "hơn", "khoảng" được lệch chừng này so với bài. */
export const APPROXIMATE_TOLERANCE = 0.05;
/** Từ đứng trước cho biết con số chỉ là ước chừng. */
export const APPROXIMATORS: readonly string[] = ["gần", "hơn", "khoảng", "chừng", "xấp xỉ", "tầm", "trên", "dưới"];
/** Đơn vị khiến số viết bằng chữ là dữ kiện đo được; số đếm kiểu "hai đội", "hai lượt" không tính. */
export const COUNTED_UNITS: readonly string[] = [
  "bàn", "điểm", "trận", "năm", "tháng", "tuần", "tuổi", "bậc", "phút", "triệu", "tỷ", "tỉ", "danh hiệu", "chức vô địch",
];
/** Số bằng chữ tiếng Anh trong bài nguồn. */
export const ENGLISH_NUMBERS: Readonly<Record<string, number>> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, first: 1, second: 2, third: 3,
  fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, january: 1, february: 2, march: 3, april: 4, june: 6, july: 7,
  august: 8, september: 9, october: 10, november: 11, december: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
};
/** Từ viết hoa vì đứng đầu câu, không phải tên riêng. */
export const STARTER_WORDS: readonly string[] = [
  "theo", "còn", "ở", "tại", "từ", "với", "nhưng", "và", "sang", "đội", "ông", "bà", "cô", "anh", "họ", "cầu", "trận", "huyền", "tiền", "hậu",
  "thủ", "sau", "trước", "khi", "dù", "nếu", "vì", "đến", "giờ", "riêng", "cũng", "rời", "mùa", "phút", "chiều", "tối", "sáng", "đêm", "ngày",
  "năm", "tháng", "hôm", "giải", "hạng", "tin", "tòa", "toà", "lần", "vụ", "người", "huấn", "chân", "liên", "câu", "bên", "cùng", "nhờ", "bước", "đây", "đó",
  "thế", "vậy", "nhắc", "mình", "chúng", "cả", "chào", "chúc", "hẹn", "cảm", "một", "hai", "ba", "không", "chuyện", "lịch", "kết", "bàn", "phía",
];
/** Chữ hay viết hoa trong cụm tiếng Việt mà bản thân không định danh ai. */
export const GENERIC_CAPITALS: readonly string[] = ["cúp", "siêu", "giải", "chủ", "nhật", "thứ", "vàng", "liên", "đoàn", "bóng", "đá", "ngoại", "hạng", "tết", "đại", "dương", "tây"];
/** Địa danh, sân, giải viết hoa: không phải tên người. Tên nước lấy thêm từ `NAME_ALIASES`. */
export const PLACE_WORDS: readonly string[] = [
  "việt", "nam", "đông", "á", "london", "manchester", "milan", "italy", "argentina", "brazil", "canada", "uruguay", "old", "trafford", "san", "siro",
  "pleiku", "tô", "châu", "cup", "copa", "world", "premier", "league", "v-league", "v", "united", "city", "serie","champions", "fifa", "afc", "asean", "asian", "mls", "olimpia",
];
/** Từ khiến một câu đùa thành vô duyên: chấn thương, tòa án, cái chết, bệnh. */
export const SENSITIVE_BANTER: readonly string[] = [
  "chấn thương", "đau", "chết", "qua đời", "tử vong", "tòa", "toà", "kết án", "tuyên án", "bản án", "ngồi tù", "đi tù", "án tù", "phẫu thuật", "bệnh viện",
  "ung thư", "xâm hại", "hành hung", "bạo lực", "tai nạn",
];
/** Cụm mở một câu chuyển đoạn hay chào hỏi; tin nặng chỉ nhận loại này khi không dẫn chứng. */
export const TRANSITION_CUES: readonly string[] = [
  "tin cuối", "tin tiếp", "tiếp theo", "chuyển sang", "sang", "qua", "còn", "ghé", "rời", "đến từ", "bây giờ", "giờ", "chào", "hẹn gặp", "cả nhà", "bản tin", "mở đầu",
];
/** Việc đã xong: cách câu nói ra và cách câu trích, Việt hay Anh, cho thấy đã xong. */
export const DONE_CLAIMS: readonly GuardedClaim[] = [
  { label: "sa thải", said: /(?<!\p{L})sa thải(?!\p{L})/iu, proof: /sa thải|\b(?:sacked|sacking|sacks|dismiss(?:ed|al|ing)?)\b/iu },
  { label: "bổ nhiệm", said: /(?<!\p{L})bổ nhiệm(?!\p{L})/iu, proof: /bổ nhiệm|\b(?:appointed|appoints)\b/iu },
  { label: "ký", said: /(?<!\p{L})ký(?!\p{L})/iu, proof: /(?<!\p{L})ký(?!\p{L})|theo bản hợp đồng|\b(?:signed|signs|re-signed|agreed an? [\w-]+(?: [\w-]+){0,4} deal)\b/iu },
  { label: "gia nhập", said: /(?<!\p{L})gia nhập(?!\p{L})/iu, proof: /gia nhập|chiêu mộ|\b(?:joins|joined|signed|re-signed)\b/iu },
];
/** Cách nói trong câu kịch bản cho thấy việc chưa xong, nên không đòi bằng chứng đã xong. */
export const OPEN_CLAIM_WORDS: readonly string[] = [
  "cân nhắc", "đang", "sẽ", "muốn", "tin đồn", "đề xuất", "có thể", "chưa", "không", "sắp", "đàm phán", "dự kiến", "nếu", "đề nghị", "để",
];
/** Cách nói thêm trong câu trích cho thấy việc chưa xong. */
export const PENDING_QUOTE_WORDS: readonly string[] = ["đề xuất", "close to", "closer to", "talks"];
/** Từ ngần này bài cùng gắn mốc phút thì một bài kể khác không làm mất mốc. */
export const MIN_BACKING_REPORTS = 3;
/** Cách gọi tiếng Anh cho tên viết tiếng Việt; bài có vế phải thì câu được dùng vế trái. */
export const NAME_ALIASES: readonly (readonly [string, RegExp])[] = [
  ["Anh", /\b(?:england|english|british|britain|uk|premier league|women's super league|wsl)\b/i],
  ["Saudi Arabia", /\b(?:a rap xe ut|saudi)\b/i],
  ["Ngoại hạng Anh", /\bpremier league\b/i],
  ["Tây Ban Nha", /\b(?:spain|spanish|laliga|la liga)\b/i],
  ["Đức", /\b(?:germany|german|bundesliga)\b/i],
  ["Brazil", /\bbrazilian\b/i],
  ["Argentina", /\bargentin(?:e|ian)\b/i],
  ["Uruguay", /\buruguayan\b/i],
  ["Canada", /\bcanadian\b/i],
  ["Pháp", /\b(?:france|french|ligue 1)\b/i],
  ["Ý Italy Italia", /\b(?:italy|italian|serie a)\b/i],
  ["Bồ Đào Nha", /\b(?:portugal|portuguese)\b/i],
  ["Hà Lan", /\b(?:netherlands|dutch)\b/i],
  ["Đan Mạch", /\b(?:denmark|danish|dane)\b/i],
  ["Thổ Nhĩ Kỳ", /\b(?:turkey|turkish|turkiye)\b/i],
  ["Thụy Sĩ", /\b(?:switzerland|swiss)\b/i],
  ["Thụy Điển", /\b(?:sweden|swedish|swede)\b/i],
  ["Na Uy", /\b(?:norway|norwegian)\b/i],
  ["Bỉ", /\b(?:belgium|belgian)\b/i],
  ["Mỹ", /\b(?:usa|us|american|united states|mls)\b/i],
  ["Bắc Mỹ", /\b(?:north america|mls|usa|canada)\b/i],
  ["Úc", /\b(?:australia|australian|aussie)\b/i],
  ["Nhật Bản", /\b(?:japan|japanese)\b/i],
  ["Thái Lan", /\b(?:thailand|thai)\b/i],
  ["Ả Rập Xê Út", /\bsaudi\b/i],
  ["châu Âu", /\b(?:europe|european|uefa|champions league)\b/i],
  ["châu Á Á", /\b(?:asia|asian|afc)\b/i],
  ["Giáng sinh", /\bchristmas\b/i],
  ["Thành phố Hồ Chí Minh", /\bhcm\b/i],
  ["World Cup", /\bworld cup\b/i],
  ["Quả bóng vàng", /\bballon d.?or\b/i],
  ["Chiếc giày vàng", /\bgolden (?:boot|shoe)\b/i],
  ["Cúp C1", /\bchampions league\b/i],
  ["Cúp Liên đoàn Anh", /\b(?:carabao cup|league cup|efl cup)\b/i],
];
/** Cảm xúc, độc nhất, lần đầu, kỷ lục: các khẳng định người viết hay tự thêm. */
export const GUARDED_CLAIMS: readonly GuardedClaim[] = [
  { label: "hài lòng", said: /(?<!\p{L})(?:hài lòng|mãn nguyện)/iu, proof: /hài lòng|mãn nguyện|ưng ý|vui|hạnh phúc|pleased|happy|satisfied|delighted/iu },
  { label: "thất vọng", said: /(?<!\p{L})thất vọng/iu, proof: /thất vọng|buồn|disappoint|frustrat|gutted/iu },
  { label: "tức giận", said: /(?<!\p{L})(?:tức giận|phẫn nộ|bức xúc|nổi giận)/iu, proof: /tức giận|phẫn nộ|bức xúc|nổi giận|angry|furious|anger|fum(?:ed|ing)|outrage/iu },
  { label: "tự hào", said: /(?<!\p{L})tự hào/iu, proof: /tự hào|hãnh diện|proud|pride/iu },
  { label: "duy nhất", said: /(?<!\p{L})duy nhất/iu, proof: /duy nhất|\b(?:only|lone|sole|solitary|solely)\b/iu, anyone: true },
  { label: "lần đầu", said: /(?:lần đầu (?:tiên|kể từ)|(?:là|để|đây là) lần đầu)(?!\p{L})/iu, proof: /lần đầu|đầu tiên|\b(?:first|maiden|debut)\b/iu, anyone: true },
  { label: "kỷ lục", said: /(?<!\p{L})kỷ lục/iu, proof: /kỷ lục|\brecord\b/iu, anyone: true },
  { label: "thừa nhận", said: /(?<!\p{L})thừa nhận/iu, proof: /thừa nhận|\b(?:admit(?:s|ted)?|confess(?:es|ed)?|concede[sd]?)\b/iu, anyone: true },
  { label: "phủ nhận", said: /(?<!\p{L})(?:phủ nhận|bác bỏ)/iu, proof: /phủ nhận|bác bỏ|\b(?:den(?:y|ies|ied)|rejects?|rejected)\b/iu, anyone: true },
];
/** Động từ và trợ từ khiến câu có tên riêng là một khẳng định, không còn là lời dẫn. */
export const ASSERTIVE_WORDS: readonly string[] = [
  "đã", "đang", "sẽ", "vừa", "bị", "được", "thắng", "thua", "hòa", "hoà", "đánh bại", "ghi", "lập", "gia nhập", "chia tay", "sa thải", "bổ nhiệm",
  "chiêu mộ", "cho biết", "tuyên bố", "khẳng định", "thừa nhận", "tiết lộ", "hài lòng", "khen", "chỉ trích", "phản đối", "muốn", "quan tâm",
  "cân nhắc", "từ chối", "đồng ý", "trở lại", "ra đi", "chấn thương", "vô địch", "xuống hạng", "dẫn đầu", "giành", "khoác áo", "ký",
];
/** Cảm xúc, phát ngôn, việc đã làm: gán cho người hay đội thật thì câu đùa cũng phải có nguồn. */
export const CLAIMED_WORDS: readonly string[] = [
  "hài lòng", "vui", "buồn", "khóc", "thất vọng", "tức giận", "lo lắng", "tự tin", "tự hào", "hạnh phúc", "hối hận", "mãn nguyện",
  "nói", "bảo", "nghĩ", "cho biết", "tuyên bố", "khẳng định", "thừa nhận", "tiết lộ", "chia sẻ", "hứa", "khen", "chê", "chỉ trích", "than",
  "muốn", "tin rằng", "thắng", "thua", "hòa", "hoà", "ghi bàn", "ký", "gia nhập", "chia tay", "sa thải", "bổ nhiệm", "chấn thương",
  "vô địch", "xuống hạng", "dẫn đầu",
];
/** Mốc thời gian gắn với sự việc; "sáng nay" của lời chào không nằm ở đây. */
export const EVENT_TIME = /(?<!\p{L})(?:(?:tối|đêm|chiều|sáng) qua|hôm qua|phút (?:thứ )?\d|(?:ngày|tháng) \d|năm ngoái|(?:mùa|tuần) trước|hôm (?:chủ nhật|thứ))/iu;
