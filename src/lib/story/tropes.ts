// Mô-típ cho bộ truyện mới (lệnh `newseries:<key>` trong pipeline/new-series.ts). Ý tưởng tự sáng tác — chỉ dùng mô-típ chung
// của thể loại (trùng sinh, xuyên không, hệ thống), không bám cốt truyện/nhân vật của bộ đã xuất bản.
import type { Series } from "@/db/schema";
import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";
import { promptText } from "@/lib/prompts/store";

/** Một mô-típ: khoá lệnh, thể loại hiển thị và ý tưởng (đọc từ kho prompt). */
export type Trope = {
  /** Khoá dùng trong lệnh `newseries:<key>`. */
  key: string;
  /** Thể loại hiển thị của bộ truyện. */
  genre: string;
  /** Ý tưởng tự sáng tác của mô-típ. */
  idea: string;
};

/** Khai báo công khai của một mô-típ: khoá lệnh, thể loại và khoá prompt chứa ý tưởng. */
type TropeSpec = {
  /** Khoá lệnh. */
  key: string;
  /** Thể loại hiển thị. */
  genre: string;
  /** Khoá prompt chứa ý tưởng. */
  ideaKey: StoryPromptKey;
};

/** Các mô-típ công khai: tên khoá lệnh, thể loại và nơi lấy ý tưởng. */
const TROPE_SPECS: readonly TropeSpec[] = [
  { key: "trungsinh", genre: "tu tiên · trùng sinh", ideaKey: StoryPromptKey.XianxiaTropeTrungsinh },
  { key: "xuyenkhong", genre: "tu tiên · xuyên không", ideaKey: StoryPromptKey.XianxiaTropeXuyenkhong },
  { key: "hethong", genre: "tu tiên · hệ thống", ideaKey: StoryPromptKey.XianxiaTropeHethong },
  { key: "giaunghe", genre: "tu tiên · giả heo ăn hổ", ideaKey: StoryPromptKey.XianxiaTropeGiaunghe },
];

/** Mô-típ cho bộ truyện mới, ý tưởng đọc từ kho prompt. */
export function tropes(): Trope[] {
  return TROPE_SPECS.map(({ key, genre, ideaKey }) => ({ key, genre, idea: promptText(ideaKey) }));
}

/** Mô-típ theo khoá lệnh; sai khoá thì báo các khoá hợp lệ. */
export function tropeOf(key: string): Trope {
  const allTropes = tropes();
  const found = allTropes.find((x) => x.key === key.trim());
  if (!found) {
    const validKeys = allTropes.map((x) => x.key).join(", ");

    throw new Error(`Không có mô-típ "${key}" — chọn: ${validKeys}`);
  }

  return found;
}

/** Cấu hình vận hành lấy từ bộ đang chạy (chế độ tập, giọng, tự duyệt/đăng) để bộ mới chạy y như vậy; bật autopilot.
 * Không có bộ mẫu thì tắt tự đăng YouTube — chủ kênh tự duyệt và tự đẩy video (chốt 14/12/2026). */
export function seriesSettingsFrom(template: Series | undefined) {
  if (!template) return { autopilot: true, autoApprove: true, autoPublish: false };
  const { targetWords, autoApprove, chaptersPerDay, episodeChapters, ttsVoice, makeShort, autoPublish, voiceStyle } = template;
  return { targetWords, autoApprove, chaptersPerDay, episodeChapters, ttsVoice, makeShort, autoPublish, voiceStyle, autopilot: true };
}
