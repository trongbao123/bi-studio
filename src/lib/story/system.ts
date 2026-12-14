// Thần Ấn Thôn Phệ thành "hệ thống" kiểu truyện audio hit: luật ghi vào bible của bộ (không sửa prompt chung),
// để mọi dàn ý/chương sau tự bám. Lệnh vận hành: render.ts "hethong:<seriesId>" (pipeline/he-thong.ts).

import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";
import { promptText } from "@/lib/prompts/store";

/** Dòng đánh dấu mục hệ thống trong bible: có dấu này thì không chèn lại. */
export const SYSTEM_MARK = "## THẦN ẤN — HỆ THỐNG";

/** Mục luật "hệ thống" ghi vào bible của bộ, mở đầu bằng `SYSTEM_MARK` (đọc từ kho prompt). */
export function systemSection(): string {
  const mark = SYSTEM_MARK;
  const sectionText = promptText(StoryPromptKey.XianxiaSystemSection, { mark });

  return sectionText;
}

/** Giọng văn của bộ truyện hệ thống (đọc từ kho prompt). */
export function systemStyle(): string {
  const styleText = promptText(StoryPromptKey.XianxiaSystemStyle);

  return styleText;
}

/** Thêm mục hệ thống vào cuối bible; đã có thì giữ nguyên (chạy lệnh nhiều lần không chèn trùng). */
export function withSystemSection(bible: string) {
  if (bible.includes(SYSTEM_MARK)) {
    return bible;
  }

  const section = systemSection();
  const merged = `${bible.trimEnd()}\n\n${section}`;

  return merged;
}

/**
 * Chương được trả về dàn ý để viết lại theo luật mới: đã viết (không còn "outline"), chưa có video nào,
 * và nằm SAU chương cuối cùng đã có video — không đụng chương đã đọc giọng/đã đăng, không tạo lỗ hổng mạch truyện.
 */
export function resettableChapters<C extends { id: number; number: number; status: string }>(list: C[], chapterIdsWithVideo: Set<number>): C[] {
  const lastWithVideo = Math.max(0, ...list.filter((c) => chapterIdsWithVideo.has(c.id)).map((c) => c.number));
  return list.filter((c) => c.status !== "outline" && !chapterIdsWithVideo.has(c.id) && c.number > lastWithVideo);
}
