import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";
import { promptText } from "@/lib/prompts/store";

/** Luật không dùng tên nhân vật ở tiêu đề/thumbnail (đọc từ kho prompt). */
export function noNameRule(): string {
  return promptText(StoryPromptKey.MetaNoNameRule);
}

/** Khuôn tiêu đề giật tít dùng chung cho tiêu đề video và Short (đọc từ kho prompt). */
export function hookTitleRule(): string {
  return promptText(StoryPromptKey.MetaHookTitleRule);
}

/** Nhịp mở đầu tập: giây đầu, câu khác biệt, khoảnh khắc gay cấn (đọc từ kho prompt). */
export function coldOpenRule(): string {
  return promptText(StoryPromptKey.MetaColdOpenRule);
}

/** Luật chữ thumbnail (đọc từ kho prompt). */
export function thumbTextRule(): string {
  return promptText(StoryPromptKey.MetaThumbTextRule);
}
