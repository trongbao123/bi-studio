import type { OpeningGateStatus } from "@/db/schema";
import { LifeElderIssue } from "../enums/LifeElderIssue.enum";
import type { AiJobId } from "@/lib/ai/jobs";
import type { LifeOutlineEnding } from "../life-outline-rounds";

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
/** Người dẫn xưng "tôi" ngoài thoại (câu mở bằng "Tôi"): thân ngôi thứ nhất, không dùng danh xưng ngôi ba làm bằng chứng người kể. */
export const LIFE_ELDER_FIRST_PERSON_NARRATION = /(?:^|[.!?\n]\s*)[Tt]ôi(?!\p{L})/u;
/** Danh xưng nữ (chữ thường) trong lời dẫn ngôi thứ ba. */
export const THIRD_PERSON_FEMALE_TITLE = "bà";
/** Ngôi thứ ba: người dẫn nêu "bà/ông <Tên>, năm nay N tuổi" hoặc "Năm nay bà đã N tuổi" ngoài thoại; nhóm 1 là danh xưng, nhóm 2 là tuổi. */
export const LIFE_ELDER_THIRD_PERSON_IDENTITY_PATTERN = /(?<![\p{L}\p{M}])([Bb]à|[Ôô]ng)\s+\p{Lu}[\p{Ll}\p{M}]*(?:\s+\p{Lu}[\p{Ll}\p{M}]*){0,3}\s*[,;]?\s*(?:người mẹ chồng\s+)?(?:(?:năm\s+nay|hiện\s+nay|đã|vừa\s+tròn)\s+)?(\d{2})\s*tuổi/gu;
/** Ngôi thứ ba dùng đại từ: "Năm nay bà đã 68 tuổi"; nhóm 1 là danh xưng, nhóm 2 là tuổi (cùng thứ tự với mẫu có tên). */
export const LIFE_ELDER_THIRD_PERSON_PRONOUN_PATTERN = /(?:năm|hiện)\s+nay\s+([Bb]à|[Ôô]ng)\s+(?:đã\s+|vừa\s+tròn\s+)?(\d{2})\s*tuổi/giu;
/** Số ký tự trước mốc tuổi ngôi ba để nhận ra một mốc thời gian quá khứ ("Năm bà Lân 20 tuổi", "Hồi bà 30 tuổi"). */
export const LIFE_ELDER_THIRD_PERSON_TIME_CONTEXT_CHARS = 14;
/** Từ chỉ mốc thời gian đứng ngay trước danh xưng: tuổi đó không phải tuổi hiện tại. */
export const LIFE_ELDER_THIRD_PERSON_TIME_PREFIX = /(?<!\p{L})(?:năm|hồi|lúc|khi|từ|ngày)(?:\s+(?:ấy|đó|ây))?[\s,]*$/iu;
/** Bound local temporal context so identity checking remains linear in body length. */
export const LIFE_ELDER_AGE_CONTEXT_CHARS = 32;
/** An age explicitly attached to a historical event is not a present identity. */
export const LIFE_ELDER_HISTORICAL_AGE_SUFFIX = /^\s*[,;]?\s*(?:khi|lúc\s+đó)(?!\p{L})/iu;
/** A preceding explicit time marker can scope a short standalone age sentence. */
export const LIFE_ELDER_HISTORICAL_AGE_PREFIX = /lúc\s+đó[\s,:;]*$/iu;
/** Explicit present wording takes precedence over adjacent retrospective context. */
export const LIFE_ELDER_PRESENT_AGE_PATTERN = /(?:năm|hiện)\s+nay(?!\p{L})/iu;
/** Quoted third-party dialogue cannot establish narrator identity. */
export const LIFE_ELDER_QUOTED_SPEECH = /[“"][^”"\n]*[”"]|(?:^|\n)\s*[—–-]\s+[^\n]*/gu;
/** Family relationships require a whole phrase, not an ambiguous single word. */
export const LIFE_ELDER_FAMILY_PATTERN = /(?<!\p{L})(?:con\s+(?:trai|gái|dâu|rể|cái)|(?:các\s+)?con\s+tôi)(?!\p{L})/iu;
/** A named asset or an amount with a money unit is concrete evidence. */
export const LIFE_ELDER_ASSET_PATTERN = /(?<!\p{L})(?:sổ\s+đỏ|lương\s+hưu|tiền\s+(?:dưỡng\s+già|phòng\s+thân|tiết\s+kiệm)|(?:căn|mảnh|bán|chia)\s+(?:nhà|đất)|\d+(?:[.,]\d+)*\s*(?:triệu|tỷ|tỉ|nghìn|ngàn|đồng))(?!\p{L})/iu;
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
/** Existing AI routing keys used by the nonpersisting elder candidate flow. */
export const LIFE_ELDER_AI_JOBS = {
  /** Initial and continued story prose. */
  writer: "writer",
  /** Elder source replanning before the title is locked. */
  outline: "outline",
  /** Grade before writing the body. */
  outlineDoctor: "outline-doctor",
  /** Grade the complete script. */
  scriptDoctor: "script-doctor",
  /** Summary of the actual final source. */
  summary: "summary",
  /** Source-grounded publication metadata. */
  metadata: "seo",
} as const satisfies Record<string, AiJobId>;

/** Original Outline Doctor outcomes; preview eligibility never changes their meaning. */
export const LIFE_ELDER_OUTLINE_ENDINGS = {
  /** Meets the unchanged production grading threshold. */
  passed: "passed",
  /** Exhausted the existing bounded revision loop. */
  roundLimit: "round-limit",
  /** Grading or revision provider failed. */
  error: "error",
  /** Existing Doctor found no further actionable corrections. */
  noFixableFindings: "no-fixable-findings",
  /** Operator disabled the grading loop. */
  disabled: "disabled",
} as const satisfies Record<string, LifeOutlineEnding>;

/** Explicit ownership disputes take priority over a generic mention of a deceased spouse. */
export const LIFE_ELDER_INHERITANCE_PATTERN = /sổ\s+đỏ|di\s+chúc|thừa\s+kế|sang\s+tên|chia\s+(?:đất|nhà|gia\s+tài|tài\s+sản)|(?:đòi|cướp|chiếm|tranh|bán)\s+(?:lấy\s+)?(?:căn\s+)?(?:nhà|đất)/iu;
/** Explicit first-person family roles, never a name-based gender guess. */
export const LIFE_ELDER_MALE_NARRATOR_PATTERN = /(?:vợ|bà\s+nhà)\s+tôi|(?:tôi\s+(?:tên\s+là|là|tên)\s+(?:người\s+)?(?:cha|bố|ông)(?!\p{L}))|người\s+kể\s*:[^\n]*(?:người\s+cha|người\s+bố|ông(?!\p{L})|nam(?!\p{L}))/iu;
/** Explicit first-person spouse or maternal role. */
export const LIFE_ELDER_FEMALE_NARRATOR_PATTERN = /(?<!vợ\s)(?:chồng|ông\s+nhà)\s+tôi|(?:tôi\s+(?:tên\s+là|là|tên)\s+(?:người\s+)?(?:mẹ|bà)(?!\p{L}))|người\s+kể\s*:[^\n]*(?:người\s+mẹ|bà(?!\p{L})|nữ(?!\p{L}))/iu;

/** Giá trị giới tính nữ của hồ sơ nhân vật chính. */
export const LIFE_ELDER_FEMALE = "female" as const;

/** Từ "tôi" đứng riêng trong lời dẫn (không phải chữ ghép như "tôi tớ"). */
export const LIFE_ELDER_FIRST_PERSON_WORD = /(?<!\p{L})[Tt]ôi(?!\p{L})/u;
/** Lời không phải người dẫn nói: thoại trong «», “”, "", ‘’, dòng gạch đầu và phần dòng sau "viết:", "ghi:", "nghĩ:", "đọc:". */
export const LIFE_ELDER_NON_NARRATION = /«[^»]*»|“[^”]*”|‘[^’]*’|"[^"\n]*"|(?:^|\n)\s*[—–-]\s+[^\n]*|(?<!\p{L})(?:viết|ghi|nghĩ|đọc)\s*:[^\n]*/giu;

/** "ông/bà nhà tôi" vừa là chồng/vợ vừa là ông/bà trong nhà ("Giỗ ông nhà tôi"), không đủ để biết người kể là nam hay nữ. */
export const LIFE_ELDER_AMBIGUOUS_KIN = /(?<!\p{L})(?:ông|bà)\s+nhà\s+tôi/giu;

/** Cảnh báo chủ kênh (không chặn dựng) khi thân truyện xưng "tôi" là nhân vật nữ mà người dẫn chuyện của kênh là nam. */
export const LIFE_FEMALE_FIRST_PERSON_MESSAGE = "Có vẻ kể ngôi thứ nhất của nhân vật nữ — nên viết lại ngôi ba vì người dẫn là giọng nam.";

/** Doctor feedback and owner-visible diagnostics share these messages. */
export const LIFE_ELDER_ISSUE_MESSAGES: Record<LifeElderIssue, string> = {
  [LifeElderIssue.InvalidProfile]: "Hồ sơ người kể cao tuổi không hợp lệ.",
  [LifeElderIssue.ChannelCta]: "Thân truyện có lời kêu gọi tương tác kênh ngoài khoảng giữa truyện (50–70% độ dài); lời mời đúng chỗ ở giữa truyện được giữ.",
  [LifeElderIssue.NarratorAge]: "Tuổi người kể trong thân không khớp hồ sơ 60–75 tuổi.",
  [LifeElderIssue.NarratorGender]: "Giới tính người kể trong thân chưa xác nhận đúng hồ sơ.",
  [LifeElderIssue.Family]: "Thân truyện thiếu quan hệ con cái/con dâu/con rể cụ thể.",
  [LifeElderIssue.Asset]: "Thân truyện thiếu tài sản hoặc khoản tiền cụ thể.",
};

/** Validate the original narrator evidence in the final body. */
export const LIFE_ELDER_BODY_STAGE = "elder-body";

/** Script Doctor gate chưa chấm được — chưa đủ căn cứ để đưa bản viết lại cho chủ kênh duyệt. */
export const LIFE_ELDER_UNGRADED_GATE_STATUS: OpeningGateStatus = "pending"; // clean-scan-allow: OpeningGateStatus là union jsonb trong schema.ts, chưa có enum; hằng này là nơi duy nhất đặt tên giá trị
