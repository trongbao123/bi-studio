/** Danh mục giọng VieNeu-TTS dùng chung cho pipeline (tts-vieneu.ts) và màn flow — một nguồn sự thật, không phụ thuộc Node. */
export type VieneuVoice = { name: string; gender: "male" | "female"; note: string };

/** Hai preset được danh mục xác định là giọng lớn tuổi. */
export const ELDER_NARRATORS = { male: "Thiền Tâm Đức", female: "Kim Thanh" } as const;

/** Tên giọng khớp nhãn preset của VieNeu (tts_vieneu.py khớp theo tên). Mô tả là vai đã dùng, không phải đánh giá âm sắc. */
export const VIENEU_CATALOG: readonly VieneuVoice[] = [
  { name: "Đức Trí", gender: "male", note: "người kể chuyện đời nam (mặc định)" },
  { name: "Thái Sơn", gender: "male", note: "giọng trung niên, dùng cho thoại" },
  { name: ELDER_NARRATORS.male, gender: "male", note: "giọng lớn tuổi, dùng cho thoại" },
  { name: "Thiện Minh", gender: "male", note: "giọng trung niên, dùng cho thoại" },
  { name: "Minh Triết", gender: "male", note: "giọng trung niên, dùng cho thoại" },
  { name: "Quốc Tuấn", gender: "male", note: "giọng trẻ, dùng cho thoại" },
  { name: "Xuân Vĩnh", gender: "male", note: "giọng trẻ, dùng cho thoại" },
  { name: "Adam", gender: "male", note: "giọng trẻ, dùng cho thoại" },
  { name: "Thanh Bình", gender: "male", note: "người dẫn phim tài liệu lịch sử (mặc định)" },
  { name: "Thục Đoan", gender: "female", note: "người kể chuyện đời nữ (mặc định)" },
  { name: "Ngọc Linh", gender: "female", note: "giọng nữ được chủ kênh khen, dùng cho thoại" },
  { name: "Mỹ Duyên", gender: "female", note: "giọng nữ được chủ kênh khen, dùng cho thoại" },
  { name: ELDER_NARRATORS.female, gender: "female", note: "giọng lớn tuổi, dùng cho thoại" },
  { name: "Đoan Trang", gender: "female", note: "giọng trung niên, dùng cho thoại" },
  { name: "Quỳnh Anh", gender: "female", note: "giọng trẻ, dùng cho thoại" },
];

/** Người kể mặc định (chủ kênh chọn 28/11/2026) khi bộ chưa chọn riêng. */
export const DEFAULT_NARRATORS = { male: "Đức Trí", female: "Thục Đoan", history: "Thanh Bình" } as const;

/** Lựa chọn người kể của một bộ; khoá vắng = dùng mặc định. */
export type NarratorChoice = { male?: string; female?: string; history?: string };
export type NarratorSlot = keyof NarratorChoice;

/** app_settings: { [seriesId]: NarratorChoice } — lưu trong jsonb có sẵn, không cần migration. */
export const NARRATORS_KEY = "tts_narrators";

const SLOT_GENDER: Record<NarratorSlot, VieneuVoice["gender"] | null> = { male: "male", female: "female", history: null };

/** Tên giọng hợp lệ cho ô người kể (đúng giới với ô nam/nữ; ô lịch sử nhận mọi giọng). */
export function isValidNarrator(slot: NarratorSlot, name: string): boolean {
  const voice = VIENEU_CATALOG.find((v) => v.name === name);
  if (!voice) return false;
  const gender = SLOT_GENDER[slot];
  return gender === null || voice.gender === gender;
}

/** Lựa chọn của một bộ trong giá trị đã lưu; bỏ mọi giá trị sai/lạ để dữ liệu hỏng không làm hỏng render. */
export function narratorsOf(saved: unknown, seriesId: number): NarratorChoice {
  const entry = typeof saved === "object" && saved !== null ? (saved as Record<string, unknown>)[String(seriesId)] : null;
  if (typeof entry !== "object" || entry === null) return {};
  const raw = entry as Record<string, unknown>;
  const choice: NarratorChoice = {};
  for (const slot of Object.keys(SLOT_GENDER) as NarratorSlot[]) {
    const name = raw[slot];
    if (typeof name === "string" && isValidNarrator(slot, name)) choice[slot] = name;
  }
  return choice;
}

/** Giọng VieNeu thực sự dùng cho một ô: lựa chọn của bộ, thiếu thì mặc định. */
export const narratorFor = (slot: NarratorSlot, choice: NarratorChoice | undefined, fallback: string = DEFAULT_NARRATORS[slot]) => choice?.[slot] ?? fallback;
