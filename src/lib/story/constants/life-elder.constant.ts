/** Inclusive lower age bound for newly generated narrators. */
export const LIFE_ELDER_MIN_AGE = 60;
/** Inclusive upper age bound for newly generated narrators. */
export const LIFE_ELDER_MAX_AGE = 75;
/** Deterministic age used when old source has no eligible narrator. */
export const LIFE_ELDER_DEFAULT_AGE = 68;
/** Discovery terms extend the current reference collector. */
export const LIFE_ELDER_SEARCH_KEYWORDS = ["tâm sự tuổi già", "chuyện tuổi già con cái bất hiếu", "tuổi xế chiều", "tuổi già tiền phòng thân"] as const;
/** Numeric identity must be stated in the source body, outside quoted speech. */
export const LIFE_ELDER_IDENTITY_PATTERN = /(?:^|[.!?\n]\s*)[Tt]ôi\s+(?:(?:tên\s+là|là|tên)\s+(?:(bà|ông)\s+)?\p{Lu}[\p{Ll}\p{M}]*(?:\s+\p{Lu}[\p{Ll}\p{M}]*){0,3}\s*[,;]?\s*)?(?:(?:năm\s+nay|hiện\s+nay|đã|vừa\s+tròn)\s+)?(\d{2})\s*tuổi/gu;
/** Quoted third-party dialogue cannot establish narrator identity. */
export const LIFE_ELDER_QUOTED_SPEECH = /[“"][^”"\n]*[”"]|(?:^|\n)\s*[—–-]\s+[^\n]*/gu;
/** Family relationships require a whole phrase, not an ambiguous single word. */
export const LIFE_ELDER_FAMILY_PATTERN = /(?<!\p{L})(?:con\s+(?:trai|gái|dâu|rể|cái)|(?:các\s+)?con\s+tôi)(?!\p{L})/iu;
/** A named asset or an amount with a money unit is concrete evidence. */
export const LIFE_ELDER_ASSET_PATTERN = /(?<!\p{L})(?:sổ\s+đỏ|lương\s+hưu|tiền\s+(?:dưỡng\s+già|phòng\s+thân|tiết\s+kiệm)|(?:căn|mảnh)\s+(?:nhà|đất)|\d+(?:[.,]\d+)*\s*(?:triệu|tỷ|tỉ|nghìn|ngàn|đồng))(?!\p{L})/iu;
/** Topic hints prioritize the more specific independence/burden/love themes. */
export const LIFE_ELDER_INDEPENDENCE_PATTERN = /phòng\s+thân|không\s+ở\s+với\s+con|tự\s+lập|tự\s+lo|giữ\s+tiền|sống\s+riêng|(?:tôi|mẹ|cha|bố|bà|ông)\s+(?:quyết\s+định\s+)?(?:dọn\s+đi|về\s+quê)/iu;
/** Burden reversal distinguishes this topic from general inheritance disputes. */
export const LIFE_ELDER_BURDEN_PATTERN = /gánh\s+nặng|tự\s+đứng\s+dậy|phản\s+đòn|bỏ\s+(?:rơi|mặc)|hắt\s+hủi|cô\s+độc|cô\s+đơn|không\s+ai\s+chăm|bị\s+đuổi|con\s+(?:(?:trai|gái|dâu|rể|cái)\s+)?đuổi|chăm\s+(?:cha|mẹ|bố)|nuôi\s+(?:cha|mẹ|bố)/iu;
/** Later-life companionship needs a contextual phrase. */
export const LIFE_ELDER_LOVE_PATTERN = /tình\s+già|hôn\s+nhân\s+tuổi|tái\s+hôn|bạn\s+đời|ly\s+hôn|ngoại\s+tình|(?:chồng|vợ)\s+(?:cũ|phản\s+bội|bỏ)|bỏ\s+vợ|cưới\s+(?:vợ|chồng)/iu;
/** Number of generated body words for the nonpersisting two-minute preview. */
export const LIFE_ELDER_PREVIEW_WORDS = 350;
/** Bound full-story continuation calls when an AI repeatedly returns short text. */
export const LIFE_ELDER_MAX_PARTS = 8;

/** Routed identity of the elder story channel. */
export const LIFE_ELDER_CHANNEL = "chuyen-doi";
/** Quality routing for every generated story or publication proposal. */
export const LIFE_ELDER_AI_TIER = "quality";
/** Existing writer chain used for initial and continued body text. */
export const LIFE_ELDER_WRITER_JOB = "writer";

/** Explicit ownership disputes take priority over a generic mention of a deceased spouse. */
export const LIFE_ELDER_INHERITANCE_PATTERN = /sổ\s+đỏ|di\s+chúc|thừa\s+kế|sang\s+tên|chia\s+(?:đất|nhà|gia\s+tài|tài\s+sản)|(?:đòi|cướp|chiếm|tranh|bán)\s+(?:lấy\s+)?(?:căn\s+)?(?:nhà|đất)/iu;
/** Explicit first-person family roles, never a name-based gender guess. */
export const LIFE_ELDER_MALE_NARRATOR_PATTERN = /vợ\s+tôi|(?:tôi\s+(?:là\s+)?(?:người\s+)?(?:cha|bố|ông))|người\s+kể\s*:[^\n]*(?:người\s+cha|người\s+bố|ông(?!\p{L})|nam(?!\p{L}))/iu;
/** Explicit first-person spouse or maternal role. */
export const LIFE_ELDER_FEMALE_NARRATOR_PATTERN = /chồng\s+tôi|(?:tôi\s+(?:là\s+)?(?:người\s+)?(?:mẹ|bà))|người\s+kể\s*:[^\n]*(?:người\s+mẹ|bà(?!\p{L})|nữ(?!\p{L}))/iu;
