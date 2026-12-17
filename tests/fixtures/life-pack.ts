import type { PromptValue } from "@/lib/prompts/store";

/** Số phần tử của các danh sách song song theo thứ tự trong mã (nhãn, gợi ý, từ khoá theo mục). */
const SIZED_LIST_LENGTHS: Readonly<Record<string, number>> = {
  "life.act_briefs": 5,
  "life.act_names": 5,
  "life.climax_labels": 9,
  "life.conflict_hints": 7,
  "life.disqualifier_labels": 7,
  "life.doctor_criteria": 7,
  "life.endings": 4,
  "life.group_labels": 10,
  "life.group_themes": 10,
  "life.motif_labels": 12,
  "life.pilot_emotions": 10,
  "life.pilot_plots": 10,
  "life.pilot_titles": 10,
  "life.reference_categories": 4,
  "life.reference_ending_styles": 6,
  "life.reference_hook_types": 9,
  "life.reference_voices": 5,
  "life.rival_opening_rules": 4,
  "life.rival_samples": 6,
  "life.trope_labels": 14,
};

/** Danh sách song song mà mỗi mục là các từ khoá nối bằng `|` (số mục theo thứ tự trong mã). */
const CUE_ROW_LENGTHS: Readonly<Record<string, number>> = { "life.motif_cues": 12, "life.trope_cues": 14 };

/** Các khoá chứa nguồn regex: mặc định không bao giờ khớp văn bản. */
const NEVER_MATCH_KEYS = [
  "life.title_outcome_patterns",
  "life.title_medical_pattern",
  "life.title_object_tail_pattern",
  "life.voice_female_title_cues",
  "life.voice_male_title_cues",
  "life.voice_female_body_cues",
  "life.voice_male_body_cues",
] as const;

/** Khoá mẫu regex mà fixture cho khớp mọi văn bản (cổng hook mặc định không chặn test khác). */
const ALWAYS_MATCH_KEYS = ["life.hook_relation_pattern", "life.hook_action_pattern"] as const;

/** Hậu tố regex khớp mọi văn bản, sau marker `[khoá]`. */
const ALWAYS_MATCH_SUFFIX = "|.";

/** Hậu tố regex không bao giờ khớp: lookahead rỗng phủ định. */
const NEVER_MATCH_SUFFIX = "(?!)";

/** Danh sách có giá trị `[khoá#n]` đủ `length` phần tử. */
function markerList(key: string, length: number): PromptValue {
  return { list: Array.from({ length }, (_item, index) => `[${key}#${index + 1}]`) };
}

/** Danh sách mỗi mục hai từ khoá giả nối bằng `|`. */
function cueRowList(key: string, length: number): PromptValue {
  return { list: Array.from({ length }, (_item, index) => `[${key}#${index + 1}a]|[${key}#${index + 1}b]`) };
}

/** Danh sách một mục regex không bao giờ khớp, vẫn mở đầu bằng marker `[khoá`. */
function neverMatchList(key: string): PromptValue {
  return { list: [`[${key}]${NEVER_MATCH_SUFFIX}`] };
}

/** Gán giá trị cho nhiều khoá cùng lúc từ bảng độ dài. */
function sizedEntries(lengths: Readonly<Record<string, number>>, build: (key: string, length: number) => PromptValue): Record<string, PromptValue> {
  const entries = Object.entries(lengths).map(([key, length]) => [key, build(key, length)] as const);

  return Object.fromEntries(entries);
}

/** Mặc định có cấu trúc cho các danh sách mà mã đọc theo chỉ số, theo `|` hoặc theo regex. */
function lifeStructuredDefaults(): Record<string, PromptValue> {
  const neverMatchKeys = NEVER_MATCH_KEYS.map(key => [key, neverMatchList(key)] as const);

  return {
    ...sizedEntries(SIZED_LIST_LENGTHS, markerList),
    ...sizedEntries(CUE_ROW_LENGTHS, cueRowList),
    "life.role_synonyms": { list: ["[life.role_synonyms]=vaichuan"] },
    "life.role_short_forms": { list: ["[life.role_short_forms]=tat1|tat2"] },
    ...Object.fromEntries(neverMatchKeys),
    ...Object.fromEntries(ALWAYS_MATCH_KEYS.map(key => [key, { list: [`[${key}]${ALWAYS_MATCH_SUFFIX}`] }] as const)),
    "life.hook_abstract_pattern": neverMatchList("life.hook_abstract_pattern"),
  };
}

/** Giá trị fixture có cấu trúc cho các khoá chuyện đời mà mã đọc theo chỉ số, theo `|` hoặc theo regex (ghi đè marker mặc định). */
export function lifeFixtureOverrides(): Record<string, PromptValue> {
  return lifeStructuredDefaults();
}
